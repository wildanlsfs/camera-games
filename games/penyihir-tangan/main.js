// Penyihir Tangan: orang pertama, dunia low poly. Tangan 3D menirukan tangan pemain.
//  - Tangan KIRI: telapak menghadap kamera = maju, punggung tangan = mundur.   - KEPALA: menoleh = berputar.
//  - Tangan KANAN: pose menyiapkan sihir, melepas pose = melepaskan ke arah lingkaran bidik.
// Alur: menu → (kalibrasi) → pelajaran sihir baru → gelombang → berkah → … → gelombang 10 → menang → tanpa akhir.
import * as THREE from 'three';
import { classifyRight, leftMove, assignIdx, palmCenter, dedupeHands, isPalmUp, isPinch, palmUpScore, palmNormal } from './poses.js';
import { createPunch, inPunchReach, createShake, createCircle, createBall, createFistLatch, handSpeed, BALLS, ELEMENTS, MOVES } from './moves.js';
import { createCleave, cutHits, CLEAVE } from './cleave.js';
import { rigJoints, aimFromJoints, aimSpear, RIG } from './handrig.js';
import { buildGolem } from './golem.js';
import { createVfx } from './vfx.js';
import { chargeState, crossedReady } from './vfx-core.js';
import { idlePose, walkPose, attackPose, attackGlow, ATTACK, hurtPose, HURT_T, deathPose, DEATH_T, spawnPose, SPAWN_T, addDelta } from './golem-anim.js';
import { faceRatios, createLook, LOOK } from './look.js';
import { SPELLS, createCaster } from './spells.js';
import { FOES, FINAL_WAVE, wavePlan, MOVES_INFO, ORDER, unlockedAt, newAt, BOONS, rollBoons, modsFrom, reaction, createCombo, grade } from './waves.js';
import { createWorld, ARENA, timeFor } from './world.js';
import { createHud } from './hud.js';
import { sfx, unlock, getVolume, setVolume } from './audio.js';
import { synthHand } from './synth.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune } from './cam-light.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const store = { get(k, d) { try { const v = localStorage.getItem('penyihir:' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('penyihir:' + k, JSON.stringify(v)); } catch {} } };
const UA = navigator.userAgent || '', PHONE = matchMedia('(pointer: coarse)').matches;
const LITE = Q.get('lite') === '1' || (Q.get('lite') !== '0' && /Android/i.test(UA) && /\bTV\b|BRAVIA|SmartTV|AFT[A-Z0-9]+|Chromecast|MiBOX|Mi Box|GoogleTV|AndroidTV/i.test(UA));
const SET = { shake: store.get('shake', !matchMedia('(prefers-reduced-motion: reduce)').matches), sens: store.get('sens', 1) };

// ------------------------------------------------------------------ renderer
const canvas = $('game'), renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE, powerPreference: 'high-performance' });
renderer.localClippingEnabled = true; // belahan golem hasil Cleave dipotong dengan bidang
let pxr = Math.min(devicePixelRatio || 1, LITE ? 1 : 1.5); renderer.setPixelRatio(pxr);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 400); camera.rotation.order = 'YXZ'; scene.add(camera);
const world = createWorld(scene, { lite: LITE, mid: PHONE });
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const P = { x: 0, z: 0, yaw: 0, pitch: 0 };
const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpD = new THREE.Vector3(), Yup = new THREE.Vector3(0, 1, 0);
const vfx = createVfx(scene, camera, { lite: LITE }), VC = vfx.C, hud = createHud();
/** Lepas dari scene dan bebaskan memori GPU. geo=false untuk golem (geometrinya dipakai bersama). */
function drop(o, geo = true) { if (o.parent) o.parent.remove(o); o.traverse((m) => { if (geo && m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }

// ------------------------------------------------------------------ tangan 3D (low poly) yang menirukan tangan pemain
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]];
const Y = new THREE.Vector3(0, 1, 0);
function makeHand(skin, glove) {
  const root = new THREE.Group(); root.visible = false; camera.add(root);
  // tulang & sendi di-instance: 1 draw call untuk 21 silinder + 1 untuk 21 bola (bukan 42 mesh per tangan)
  const segs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), lam(skin), BONES.length), balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lam(skin), 21);
  segs.frustumCulled = balls.frustumCulled = false; root.add(segs, balls);
  // telapak = prisma tebal (atas & bawah + sisi), lengan jubah = kerucut di pergelangan
  const palmGeo = new THREE.BufferGeometry(); palmGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3)); { const ix = []; for (let i = 1; i < 5; i++) ix.push(0, i, i + 1, 6, 7 + i, 6 + i); for (let i = 0; i < 6; i++) { const n = (i + 1) % 6; ix.push(i, 6 + i, n, n, 6 + i, 6 + n); } palmGeo.setIndex(ix); }
  const palm = new THREE.Mesh(palmGeo, new THREE.MeshLambertMaterial({ color: skin, flatShading: true, side: THREE.DoubleSide })); palm.frustumCulled = false; root.add(palm);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(.062, .11, .34, 9, 1), lam(glove)), cuff = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .035, 9, 1), lam('#e9c56a')); sleeve.position.y = -.2; cuff.position.y = -.035; const armG = new THREE.Group(); armG.add(sleeve, cuff); root.add(armG);
  const J = Array.from({ length: 21 }, () => new THREE.Vector3()); let seen = false;
  const tip = new THREE.Group(); root.add(tip); // jangkar efek di telapak
  const M = new THREE.Matrix4(), Qa = new THREE.Quaternion(), Pa = new THREE.Vector3(), Sa = new THREE.Vector3(), Da = new THREE.Vector3(), Tj = new THREE.Vector3();
  return {
    root, J, tip, get seen() { return seen; },
    set(joints, dt) {
      if (!joints) { seen = false; root.visible = false; return; }
      const k = seen ? 1 - Math.exp(-dt / 0.07) : 1; // haluskan; muncul pertama = langsung
      joints.forEach((p, i) => J[i].lerp(Tj.set(p.x, p.y, p.z), k)); seen = true; root.visible = true;
      BONES.forEach(([a, b], i) => {
        const A = J[a], B = J[b]; Da.subVectors(B, A); const len = Da.length(); if (len < 1e-5) { Sa.set(0, 0, 0); M.compose(Pa.copy(A), Qa.identity(), Sa); segs.setMatrixAt(i, M); return; }
        Pa.addVectors(A, B).multiplyScalar(.5); Qa.setFromUnitVectors(Y, Da.normalize()); const w = .018 * (a >= 5 && a % 4 === 1 ? 1.15 : 1); Sa.set(w, len, .018); M.compose(Pa, Qa, Sa); segs.setMatrixAt(i, M);
      });
      for (let i = 0; i < 21; i++) { const r = i % 4 === 0 && i ? .017 : .02; Sa.set(r, r, r); M.compose(J[i], Qa.identity(), Sa); balls.setMatrixAt(i, M); }
      segs.instanceMatrix.needsUpdate = balls.instanceMatrix.needsUpdate = true;
      const pa = palmGeo.attributes.position, nn = Da.subVectors(J[5], J[0]).cross(Pa.subVectors(J[17], J[0])).normalize().multiplyScalar(.017); [0, 1, 5, 9, 13, 17].forEach((id, n) => { const q = J[id], k = id === 1 ? .7 : 1; pa.setXYZ(n, q.x + nn.x * k, q.y + nn.y * k, q.z + nn.z * k); pa.setXYZ(n + 6, q.x - nn.x * k, q.y - nn.y * k, q.z - nn.z * k); }); pa.needsUpdate = true;
      armG.position.copy(J[0]); Pa.addVectors(J[5], J[17]).multiplyScalar(.5); Da.subVectors(Pa, J[0]).normalize().add(Tj.set(0, .9, -.5)).normalize(); armG.quaternion.setFromUnitVectors(Y, Da);
      tip.position.copy(J[9]);
    },
  };
}
const handL = makeHand('#f1c8a0', '#4a3fb0'), handR = makeHand('#f1c8a0', '#7a3fd0');

// ------------------------------------------------------------------ state
const G = { mode: 'menu', phase: '', hp: 100, mana: 100, score: 0, wave: 0, kills: 0, t: 0, wt: 0, wd: 0, freeze: false, shake: 0, stop: 0, slowmo: 0, kick: 0, practice: false, calibT: 0, calib: [], queue: [], spawnT: 0, plan: null, owned: {}, inv: 0, stats: null, demoT: 0 };
let mods = modsFrom({}), unlocked = [];
const combo = createCombo(), CL = { ...CLEAVE };
const look = createLook(), caster = createCaster(), ball = createBall(), cleave = createCleave(CL), pun = createPunch(), latch = createFistLatch(), shX = createShake({ amp: .04, need: 3, win: .9 }), shY = createShake({ amp: .04, need: 3, win: .9 }), circ = createCircle();
const enemies = [], dying = [], shots = [], fxs = [], strikes = [], novas = [], halves = [], rocks = [];
const relAng = (x, z) => wrap(Math.atan2(-(x - P.x), -(z - P.z)) - P.yaw) * -1; // 0 = depan, + = kanan
const panOf = (p) => Math.sin(relAng(p.x, p.z)) * .8;
const shake = (v) => { if (SET.shake) G.shake = Math.max(G.shake, v); };
const hitStop = (s) => { G.stop = Math.max(G.stop, s); };

// ------------------------------------------------------------------ serpihan batu: satu InstancedMesh untuk semua ledakan
const DEB = LITE ? 60 : 160, debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lam('#ffffff'), DEB), deb = Array.from({ length: DEB }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, s: 0, r: 0 })); let debI = 0;
debris.frustumCulled = false; scene.add(debris); const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _S = new THREE.Vector3(), _C = new THREE.Color();
for (let i = 0; i < DEB; i++) { debris.setMatrixAt(i, _M.makeScale(0, 0, 0)); debris.setColorAt(i, _C.set('#fff')); }
function chunks(pos, color, n = 10, spread = 5, size = .16) {
  if (LITE) n = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) { const d = deb[debI], a = Math.random() * 6.283; d.p.copy(pos).add(tmpV.set(rnd(-.4, .4), rnd(-.3, .5), rnd(-.4, .4))); d.v.set(Math.cos(a) * rnd(.2, 1), rnd(.5, 1.5), Math.sin(a) * rnd(.2, 1)).multiplyScalar(spread); d.t = rnd(.9, 1.5); d.s = size * rnd(.5, 1.5); d.r = rnd(-8, 8); debris.setColorAt(debI, _C.set(color).offsetHSL(0, 0, rnd(-.08, .08))); debI = (debI + 1) % DEB; }
  debris.instanceColor.needsUpdate = true;
}
function stepDebris(dt) { let any = false; deb.forEach((d, i) => { if (d.t <= 0) return; any = true; d.t -= dt; d.v.y -= 14 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y < d.s * .6) { d.p.y = d.s * .6; d.v.multiplyScalar(.45); d.v.y = Math.abs(d.v.y) * .5; d.r *= .5; } const s = d.s * Math.min(1, Math.max(0, d.t) * 4); debris.setMatrixAt(i, _M.compose(d.p, _Q.setFromEuler(_E.set(d.r * d.t, d.r * d.t * .7, 0)), _S.set(s, s, s))); }); if (any) debris.instanceMatrix.needsUpdate = true; }
const ringGeo = new THREE.RingGeometry(.86, 1, 40), flashGeo = new THREE.IcosahedronGeometry(1, 1), discGeo = new THREE.CircleGeometry(1, 36);
const addM = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
function ring(pos, color, r1, life = .5) { const m = new THREE.Mesh(ringGeo, addM(color, .8)); m.rotation.x = -Math.PI / 2; m.position.set(pos.x, .08, pos.z); m.scale.setScalar(.2); scene.add(m); fxs.push({ m, grow: r1 / life, life, t0: life, k: .8 }); }
function flash(pos, r, life = .12) { const m = new THREE.Mesh(flashGeo, addM('#ffffff', 1)); m.position.copy(pos); m.scale.setScalar(r * .5); scene.add(m); fxs.push({ m, grow: r * 9, life, t0: life, k: 1 }); }
function impact(kind, at, big = false, quiet = false) { // kilat putih singkat → cincin → percikan → serpihan
  const k = big ? 1.4 : 1; vfx.spawnOut(at, (LITE ? 10 : 24) * k, 5.5 * k, VC[kind], VC[kind + 'Hot'], { life: .5, grav: 6, drag: 1.4, s0: .07 }); flash(at, .5 * k); ring(at, SPELL_COL[kind], big ? 4.4 : 2.6, .4); if (!quiet) sfx.hit(kind, panOf(at));
}
/** Lingkaran bahaya di tanah: tepi = jangkauan, isi membesar sampai saat kena. */
function telegraph(r, color = '#ff4a2a') { const g = new THREE.Group(), mat = (o) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide }), e = new THREE.Mesh(ringGeo, mat(.85)), f = new THREE.Mesh(discGeo, mat(.32)); for (const m of [e, f]) { m.rotation.x = -Math.PI / 2; g.add(m); } e.scale.setScalar(r); g.position.y = .07; g.renderOrder = 2; scene.add(g); return { g, set(x, z, k) { g.position.x = x; g.position.z = z; f.scale.setScalar(Math.max(.01, r * k)); }, off() { scene.remove(g); e.material.dispose(); f.material.dispose(); } }; }

// ------------------------------------------------------------------ musuh
function spawnEnemy(kind, at = null) {
  if (typeof kind === 'boolean') kind = kind ? 'big' : 'golem'; const F = FOES[kind], gm = buildGolem({ kind }), g = gm.root, hp = F.hp * (at ? 1 : G.plan ? G.plan.hpMul : 1); g.scale.setScalar(F.sc);
  let x = at ? at.x : 0, z = at ? at.z : 0;
  if (!at) for (let i = 0; i < 24; i++) { const arc = G.plan ? G.plan.arc : 1, a = P.yaw + rnd(-arc, arc) + (i > 12 ? rnd(-1.5, 1.5) : 0), d = F.boss ? 22 : rnd(19, 27); x = P.x - Math.sin(a) * d; z = P.z - Math.cos(a) * d; const r = Math.hypot(x, z); if (r < ARENA - 3) break; x *= (ARENA - 3) / r; z *= (ARENA - 3) / r; if (Math.hypot(x - P.x, z - P.z) > 13) break; }
  g.position.set(x, 0, z); world.resolve(g.position, F.r * .7); g.rotation.y = Math.atan2(P.x - x, P.z - z); scene.add(g);
  const e = { g, gm, kind, F, sc: F.sc, hp, max: hp, speed: F.speed * rnd(.92, 1.08) * (inp.src === 'cam' ? .85 : 1), slow: 0, wet: 0, burn: 0, hit: 0, walk: Math.random(), dummy: !!at, big: !!F.big, r: F.r, state: 'spawn', st: 0, hurtT: 9, idleT: Math.random() * 6, dealt: false, cool: rnd(.2, 1.2), rockT: rnd(1, 3), side: Math.random() < .5 ? -1 : 1, tele: null, summoned: false };
  gm.apply(spawnPose(0)); enemies.push(e); chunks(tmpD.set(x, .2, z), '#7a6a4a', F.big ? 16 : 8, 3.4, .14); if (F.boss) { sfx.boss(); shake(.7); hud.toast('Raja Golem', 'Lingkaran merah = tempat bantingan. Mundur!', 2600, 'danger'); } return e;
}
const centerOf = (e, out) => out.set(e.g.position.x, e.g.position.y + 1.3 * e.sc, e.g.position.z);
function endAttack(e, cool = rnd(.7, 1.5)) { if (e.tele) { e.tele.off(); e.tele = null; } e.state = 'walk'; e.st = 0; e.cool = cool; }
function toScreen(v) { tmpW.copy(v).project(camera); return tmpW.z > 1 || Math.abs(tmpW.x) > 1.1 ? null : [(tmpW.x * .5 + .5) * innerWidth, (-tmpW.y * .5 + .5) * innerHeight]; }
/** Satu-satunya jalan damage ke golem. kind menentukan reaksi elemen. cast = catatan ketepatan. */
function damage(e, n, { kind = '', slow = 0, wet = 0, cast = null } = {}) {
  if (e.state === 'dead') return 0;
  const rx = reaction(kind, e); if (rx.label === 'KONDUKSI') e.wet = 0; if (rx.label === 'PECAH') { e.slow = 0; sfx.hit('frost', panOf(e.g.position)); vfx.spawnOut(centerOf(e, tmpD), LITE ? 10 : 26, 6, VC.frost, VC.frostHot, { life: .5, grav: 7, drag: 1.2, s0: .08 }); }
  n *= mods.power * rx.mul; e.hp -= n; e.hit = .13; if (kind !== 'burn') e.hurtT = 0; if (slow) e.slow = Math.max(e.slow, slow); if (wet) e.wet = Math.max(e.wet, wet);
  if (cast && !cast.hit) { cast.hit = true; G.stats.hits++; }
  const dead = e.hp <= 0, sp = toScreen(tmpD.set(e.g.position.x, 2.7 * e.sc, e.g.position.z)); if (sp) hud.num(rx.label ? `${rx.label} ${Math.round(n * 10)}` : String(Math.round(n * 10)), rx.label ? 'crit' : kind === 'burn' ? 'burn' : '', sp[0] + rnd(-16, 16), sp[1]);
  if (kind !== 'burn') { hud.hitmark(dead); hitStop(dead ? .06 : rx.label ? .05 : .025); }
  if (e.F.boss && !e.summoned && e.hp < e.max * .5 && !dead) { e.summoned = true; endAttack(e, 2); for (let i = 0; i < 3; i++) G.queue.unshift('runner'); G.spawnT = .3; hud.toast('Raja memanggil Kerikil!', '', 1600, 'danger'); sfx.boss(); shake(.5); }
  if (dead) killFoe(e); return n;
}
function killFoe(e) {
  if (e.tele) { e.tele.off(); e.tele = null; } const c = centerOf(e, new THREE.Vector3()), F = e.F; e.state = 'dead'; e.st = 0; enemies.splice(enemies.indexOf(e), 1); dying.push(e);
  vfx.spawnOut(c, LITE ? 14 : 34, 6, VC.sun, VC.sunHot, { life: .8, grav: 3, drag: 1.5, s0: .08 }); chunks(c, e.big ? '#6d5a90' : e.kind === 'runner' ? '#b8935f' : '#8a90a0', F.boss ? 40 : F.big ? 20 : 11, F.big ? 6 : 4.5, .17 * e.sc); sfx.crumble(panOf(e.g.position), F.big);
  if (G.practice) return; const m0 = combo.mult, m = combo.hit(); if (m > m0) sfx.combo(m); G.score += Math.round(F.score * m); G.kills++; G.mana = Math.min(100, G.mana + (F.big ? 14 : 7)); if (mods.heal) G.hp = Math.min(mods.maxHp, G.hp + mods.heal);
  if (F.boss) { hitStop(.18); G.slowmo = 1.1; shake(.8); for (const q of enemies.slice()) damage(q, 99); } else if (!G.queue.length && !enemies.length) G.slowmo = .7;
}
function area(c, radius, dmg, o = {}) { for (const e of enemies.slice()) { const dx = e.g.position.x - c.x, dz = e.g.position.z - c.z, d = Math.hypot(dx, dz); if (d < radius + e.r * .6) { damage(e, dmg, o); if (o.burn) e.burn = o.burn; if (o.push && enemies.includes(e) && !e.F.boss) { const k = o.push / Math.max(1, d) / e.sc; e.g.position.x += dx * k; e.g.position.z += dz * k; if (e.state === 'attack' && e.st < ATTACK.topT) endAttack(e); } } } }
function hurt(n, from) {
  if (G.practice || G.inv > 0 || G.mode !== 'play' || G.phase !== 'fight') return; n *= mods.armor * (inp.src === 'cam' ? .8 : 1); G.hp -= n; G.inv = .5; G.stats.hurt += n; shake(.55); sfx.hurt(); hud.hurtFrom(relAng(from.x, from.z)); if (navigator.vibrate) try { navigator.vibrate(60); } catch {}
  if (G.hp <= 0) finish(false);
}
/** Batu lontaran: melengkung ke titik pemain saat dilempar; bisa ditembak jatuh. */
const rockGeo = new THREE.DodecahedronGeometry(.42, 0);
function throwRock(e, off = 0) {
  const o = centerOf(e, new THREE.Vector3()); o.y += 1.1 * e.sc; const a = Math.random() * 6.283, to = new THREE.Vector3(P.x + Math.cos(a) * off, 0, P.z + Math.sin(a) * off), m = new THREE.Mesh(rockGeo, lam('#b6ae9c', { emissive: e.F.boss ? '#a02a10' : '#4a7a10', emissiveIntensity: .6 })); m.scale.setScalar(e.F.boss ? 1.6 : 1); m.position.copy(o); scene.add(m);
  const T = clamp(o.distanceTo(to) / 11, 1.15, 1.9), r = e.F.boss ? 2.1 : 1.7; rocks.push({ m, o, to, t: 0, T, r, dmg: e.F.boss ? 12 : e.F.dmg, tele: telegraph(r), src: e.g.position.clone() }); sfx.throwRock(panOf(o));
}
function breakRock(k, hitPlayer) { rocks.splice(rocks.indexOf(k), 1); chunks(k.m.position, '#a59f90', 9, 4, .12); k.tele.off(); scene.remove(k.m); k.m.material.dispose(); if (hitPlayer === undefined) { sfx.crumble(panOf(k.m.position), false); return; } sfx.slam(panOf(k.to), false); ring(k.to, '#ffb04a', k.r * 1.4, .35); if (hitPlayer) hurt(k.dmg, k.src); }
function stepRocks(dt) { for (const k of rocks.slice()) { k.t += dt; const f = Math.min(1, k.t / k.T); k.m.position.lerpVectors(k.o, k.to, f); k.m.position.y += Math.sin(f * Math.PI) * 3.6; k.m.rotation.x += dt * 6; k.m.rotation.y += dt * 4; k.tele.set(k.to.x, k.to.z, f); if (Math.random() < .5) vfx.emitTrail(k.m.position, 1, VC.sun, VC.sunHot, .2, .3); if (f >= 1) breakRock(k, Math.hypot(P.x - k.to.x, P.z - k.to.z) < k.r + .25); } }

const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _bs = new THREE.Sphere(); let frustumFrame = -1, frameCount = 0;
function inView(e) { if (frustumFrame !== frameCount) { frustumFrame = frameCount; camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); } _bs.center.set(e.g.position.x, 1.4 * e.sc, e.g.position.z); _bs.radius = 2.6 * e.sc; return _fr.intersectsSphere(_bs); }
function updateGolem(e, dt) {
  const p = e.g.position, F = e.F, dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz) || 1e-3, gm = e.gm, slowK = e.slow > 0 ? .4 : 1;
  e.slow = Math.max(0, e.slow - dt); e.wet = Math.max(0, e.wet - dt); e.hit = Math.max(0, e.hit - dt); e.cool = Math.max(0, e.cool - dt); e.rockT -= dt * slowK; e.hurtT += dt; e.idleT += dt; e.st += dt * (e.state === 'attack' || e.state === 'throw' ? slowK * F.atk : 1);
  const vis = inView(e); e.g.visible = vis;
  if (e.burn > 0) { e.burn -= dt; e.burnT = (e.burnT || 0) + dt; if (vis) vfx.emitTrail(tmpV.set(p.x, 1.1 * e.sc, p.z), LITE ? 0 : 1, VC.fire, VC.fireHot, .35 * e.sc, .45); if (e.burnT >= .5) { e.burnT = 0; damage(e, .6, { kind: 'burn' }); if (e.state === 'dead') return; } }
  if (e.wet > 0 && vis && Math.random() < .3) vfx.emitTrail(tmpV.set(p.x, 1.2 * e.sc, p.z), 1, VC.water, VC.waterHot, .5 * e.sc, .4);
  e.g.rotation.y += wrap(Math.atan2(dx, dz) - e.g.rotation.y) * Math.min(1, dt * (e.state === 'attack' ? (e.st < 1 ? 2 : 0) : 5)); // arah bantingan terkunci di akhir ancang-ancang
  let pose;
  if (e.state === 'spawn') { pose = spawnPose(e.st); if (e.st >= SPAWN_T) { e.state = e.dummy ? 'idle' : 'walk'; e.st = 0; } }
  else if (e.dummy) pose = idlePose(e.idleT);
  else if (e.state === 'walk') {
    const busy = enemies.reduce((n, q) => n + (q.state === 'attack' ? 1 : 0), 0), token = busy < (G.plan ? G.plan.attackers : 2), stand = F.range && !F.boss ? 11 : F.stop; let fx = 0, fz = 0;
    if (F.range && e.rockT <= 0 && d < F.range && d > (F.boss ? 6.5 : 4) && vis && rocks.length < 4) { e.state = 'throw'; e.st = 0; e.dealt = false; }
    else if (d <= F.stop + .25 && e.cool <= 0 && token) { e.state = 'attack'; e.st = 0; e.dealt = false; e.tele = telegraph(F.hitR); sfx.windup(panOf(p)); }
    else { const want = token || F.boss ? stand : stand + 2.2; // yang tidak dapat giliran mengitari pemain, tidak menumpuk
      if (d > want) { fx = dx / d; fz = dz / d; } else if (d < want - .9) { fx = -dx / d * .6; fz = -dz / d * .6; } if (d < want + 1.5 && !F.boss) { fx += -dz / d * .45 * e.side; fz += dx / d * .45 * e.side; } }
    for (const q of enemies) if (q !== e) { const ox = p.x - q.g.position.x, oz = p.z - q.g.position.z, od = Math.hypot(ox, oz), m = (e.r + q.r) * .95; if (od < m && od > 1e-3) { fx += ox / od * (1 - od / m) * 1.6; fz += oz / od * (1 - od / m) * 1.6; } }
    const v = e.speed * slowK * dt, w0 = e.walk, mvd = Math.min(1.2, Math.hypot(fx, fz)); p.x += fx * v; p.z += fz * v; world.resolve(p, e.r * .55); e.walk += v * mvd / (2.5 * e.sc); if (F.big && Math.floor(e.walk * 2) !== Math.floor(w0 * 2) && d < 22) { sfx.step(panOf(p), clamp(1.3 - d / 22, .1, 1)); if (F.boss) shake(.1); }
    pose = mvd > .08 ? walkPose(e.walk) : idlePose(e.idleT);
  } else {
    const slam = e.state === 'attack', ang = e.g.rotation.y, cx = p.x + Math.sin(ang) * 1.7 * e.sc, cz = p.z + Math.cos(ang) * 1.7 * e.sc; pose = attackPose(e.st); if (e.tele) e.tele.set(cx, cz, clamp(e.st / ATTACK.impactT, 0, 1));
    if (!e.dealt && e.st >= ATTACK.impactT) { e.dealt = true;
      if (slam) { e.tele.off(); e.tele = null; tmpD.set(cx, .2, cz); ring(tmpD, '#ffb04a', F.hitR * 1.1, .4); chunks(tmpD, '#7a6a4a', F.big ? 18 : 9, F.big ? 6 : 4, .13 * e.sc); sfx.slam(panOf(p), F.big); shake(F.big ? .4 : .18); if (Math.hypot(P.x - cx, P.z - cz) < F.hitR) hurt(F.dmg, p); }
      else { const n = F.boss ? 3 : 1; for (let i = 0; i < n; i++) throwRock(e, i ? rnd(2.4, 4.5) : 0); e.rockT = F.boss ? rnd(5, 7) : rnd(3, 4.6); } }
    if (e.st >= ATTACK.total) endAttack(e);
  }
  if (e.state !== 'spawn' && e.hurtT < HURT_T) pose = addDelta(pose, hurtPose(e.hurtT), F.boss ? .35 : 1);
  if (vis) { gm.apply(pose); gm.tint({ flash: e.hit > 0 ? 1 : 0, ice: e.slow > 0 ? Math.min(1, e.slow) : 0, glow: e.state === 'attack' || e.state === 'throw' ? attackGlow(e.st) : .2 }); }
}

// ------------------------------------------------------------------ input
const video = $('cam'), cam = new CameraSession(video, {}); cam.bindLifecycle && cam.bindLifecycle();
let seenL = 0, seenR = 0, handsM = null, faceM = null, lastVT = -1, lastTs = 0, frameN = 0;
async function loadModels() {
  if (handsM && faceM) return;
  const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', vision = await import(V), files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
  const mk = async (cls, path, extra) => { const o = (delegate) => cls.createFromOptions(files, { baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', ...extra }); try { return await o('GPU'); } catch (_) { return await o('CPU'); } };
  [handsM, faceM] = await Promise.all([mk(vision.HandLandmarker, 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: .5, minTrackingConfidence: .5 }), mk(vision.FaceLandmarker, 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', { numFaces: 1 })]);
}
const inp = { src: 'demo', left: null, right: null, face: null, leftT: -9, rightT: -9, faceT: -9 }, HOLD = .25; // tangan hilang sesaat tidak langsung lenyap
// MediaPipe menganggap gambar sudah dicermin; kamera kita mentah, jadi label 'Left' = tangan KANAN pemain.
function handHint(hr) { const c = hr.handedness && hr.handedness[0] && hr.handedness[0][0]; return c ? (c.categoryName === 'Left' ? 'right' : 'left') : null; }
function readCam(now) {
  if (inp.src !== 'cam' || !handsM || video.readyState < 2 || video.currentTime === lastVT) return;
  lastVT = video.currentTime; lastTs = Math.max(now, lastTs + 1); frameN++;
  let hr; try { hr = handsM.detectForVideo(video, lastTs); } catch (_) { return; }
  const t = G.t, kp = dedupeHands(hr.landmarks || [], (hr.handedness || []).map((h) => (h && h[0] ? h[0].score : 0))), lm = kp.map((i) => hr.landmarks[i]), wl = kp.map((i) => (hr.worldLandmarks || [])[i]); // SATU jam (G.t) untuk semua cap waktu input
  hr = { ...hr, handedness: kp.map((i) => (hr.handedness || [])[i]) };
  const a = assignIdx(lm, { left: inp.left && t - inp.leftT < 1 ? palmCenter(inp.left.img) : null, right: inp.right && t - inp.rightT < 1 ? palmCenter(inp.right.img) : null }, handHint(hr));
  // tangan harus terlihat beberapa frame berturut-turut sebelum dipakai (kilatan deteksi sesaat diabaikan)
  seenL = a.left >= 0 ? seenL + 1 : 0; seenR = a.right >= 0 ? seenR + 1 : 0;
  if (a.left >= 0 && (seenL >= 5 || t - inp.leftT < .4)) { inp.left = { img: lm[a.left], w: wl[a.left] }; inp.leftT = t; }
  if (a.right >= 0 && (seenR >= 3 || t - inp.rightT < .4)) { inp.right = { img: lm[a.right], w: wl[a.right] }; inp.rightT = t; }
  if (frameN % (LITE ? 3 : 2) === 0 && faceM) { try { const fr = faceM.detectForVideo(video, lastTs + 0.5); const r = faceRatios((fr.faceLandmarks || [])[0]); if (r) { inp.face = r; inp.faceT = t; } } catch (_) {} }
}
// --- keyboard / mouse / sentuh: tombol = pose yang ditahan
const keys = new Set(), ptr = { x: 0, y: 0, down: false, look: null, stick: null, sx: 0, sy: 0 }, stickEl = $('stick'); let punchT = 0;
const locked = () => document.pointerLockElement === canvas, demoPlay = () => inp.src === 'demo' && G.mode === 'play';
function lockMouse() { if (PHONE || inp.src !== 'demo' || locked()) return; try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} }
addEventListener('keydown', (e) => {
  if (e.target.matches && e.target.matches('input')) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && G.mode === 'play') e.preventDefault();
  if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!$('settings').hidden) closeSet(); else if (G.mode === 'pause') resume(); else pause(); return; }
  if (G.mode === 'boon' && /^Digit[1-3]$/.test(e.code)) { const b = $('boonCards').children[+e.code.slice(5) - 1]; if (b) b.click(); return; }
  if (e.code === 'Space' && demoPlay()) demoPunch(); if (e.code === 'KeyQ' && demoPlay()) nextElement(); if (e.code === 'Enter' && demoPlay()) $('lesson-skip').click(); keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); ptr.down = false; });
const setPtr = (e) => { ptr.x = (e.clientX / innerWidth * 2 - 1) * camera.aspect; ptr.y = -(e.clientY / innerHeight * 2 - 1); };
const turn = (dx, dy, k) => { P.yaw -= dx * k * SET.sens; P.pitch = clamp(P.pitch - dy * k * SET.sens, -1.1, 1.1); };
canvas.addEventListener('pointerdown', (e) => {
  if (!demoPlay()) return; if (e.pointerType === 'mouse') { if (e.button === 2) { nextElement(); return; } if (!locked()) { setPtr(e); lockMouse(); ptr.look = e.pointerId; } ptr.down = true; if (!G.freeze) keys.add('Mouse'); return; }
  if (G.freeze) { setPtr(e); ptr.down = true; ptr.cut = e.pointerId; return; }
  if (e.clientX < innerWidth * .42 && ptr.stick === null) { ptr.stick = e.pointerId; ptr.x0 = e.clientX; ptr.y0 = e.clientY; stickEl.hidden = false; stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; stickEl.firstElementChild.style.transform = ''; } else { ptr.look = e.pointerId; ptr.lx = e.clientX; ptr.ly = e.clientY; }
});
addEventListener('pointermove', (e) => {
  if (inp.src !== 'demo') return; if (e.pointerType === 'mouse') { if (locked()) { if (G.freeze) { ptr.x = clamp(ptr.x + e.movementX / innerHeight * 2, -camera.aspect, camera.aspect); ptr.y = clamp(ptr.y - e.movementY / innerHeight * 2, -1, 1); } else turn(e.movementX, e.movementY, .0023); } else { if (G.freeze) setPtr(e); else if (e.buttons && G.mode === 'play') turn(e.movementX, e.movementY, .004); } return; }
  if (e.pointerId === ptr.cut) setPtr(e); if (e.pointerId === ptr.look) { turn(e.clientX - ptr.lx, e.clientY - ptr.ly, .0062); ptr.lx = e.clientX; ptr.ly = e.clientY; }
  if (e.pointerId === ptr.stick) { let x = (e.clientX - ptr.x0) / 52, y = (e.clientY - ptr.y0) / 52; const m = Math.max(1, Math.hypot(x, y)); ptr.sx = x / m; ptr.sy = y / m; stickEl.firstElementChild.style.transform = `translate(${ptr.sx * 46}px,${ptr.sy * 46}px)`; }
});
const ptrUp = (e) => { if (e.pointerType === 'mouse') { ptr.down = false; keys.delete('Mouse'); } if (e.pointerId === ptr.cut) { ptr.cut = null; ptr.down = false; } if (e.pointerId === ptr.look) ptr.look = null; if (e.pointerId === ptr.stick) { ptr.stick = null; ptr.sx = ptr.sy = 0; stickEl.hidden = true; } };
addEventListener('pointerup', ptrUp); addEventListener('pointercancel', ptrUp); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => { if (!locked() && demoPlay() && !PHONE) pause(); }); // Esc melepas mouse = jeda
for (const [k, b] of Object.entries(hud.slots)) { const code = 'Digit' + MOVES_INFO[k].key; b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (k === 'punch') { demoPunch(); return; } keys.add(code); const up = (q) => { if (q.pointerId !== e.pointerId) return; keys.delete(code); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); }); b.addEventListener('contextmenu', (e) => e.preventDefault()); b.tabIndex = -1; }
const KEYPOSE = [['Digit5', 'point'], ['Digit6', 'ballup'], ['Digit2', 'spear'], ['Digit3', 'sun'], ['Digit4', 'frost'], ['Digit1', 'wind'], ['Mouse', 'wind']];

// ------------------------------------------------------------------ bidikan: satu sumber untuk lingkaran bidik DAN arah tembakan
const SPELL_COL = { wind: '#5fe0a6', spear: '#ffe45e', sun: '#ffb02e', frost: '#9fe8ff', fire: '#ff8a2a', bolt: '#a9bcff', water: '#6cc4ff', punch: '#ffe9c8' }; VC.punch = VC.sun; VC.punchHot = VC.sunHot;
const CONE = { wind: .17, spear: .14, sun: .12 }, WIND_BIAS = { x: .07, y: .07 }; // kerucut bantuan (rad); koreksi Wind Cutter ~4° kiri-bawah (kamera)
const _pc = [0, 5, 9, 13, 17]; function palmC(out) { out.set(0, 0, 0); for (const i of _pc) out.add(handR.J[i]); return out.multiplyScalar(1 / _pc.length); }
let aimOverride = null; // debug/tes
function aim(kind) {
  if (kind === 'ball') return aimBall();
  if (aimOverride) return { ...aimOverride, target: null, dist: 30, ray: aimOverride.d };
  camera.updateMatrixWorld(); const eye = camera.position, l = new THREE.Vector3(0, 0, -1), cam3 = inp.src === 'cam';
  if (cam3 && handR.seen) { const a = (kind === 'spear' ? aimSpear : aimFromJoints)(handR.J).dir; l.set(a.x, a.y, a.z); if (kind === 'wind') { l.x -= WIND_BIAS.x; l.y -= WIND_BIAS.y; } l.normalize(); }
  const ray = l.applyQuaternion(camera.quaternion).clone(), o = handR.seen ? camera.localToWorld(handR.J[9].clone()) : eye.clone();
  let best = null, bs = CONE[kind] || .15, at = null; const test = (e, c, bonus) => { const v = tmpD.copy(c).sub(eye), dist = v.length(); if (dist > 48 || dist < .3) return; const ang = v.angleTo(ray) - bonus - Math.atan2(e.r || .4, dist) * .5; if (ang < bs) { bs = ang; best = e; at = c.clone(); } };
  for (const e of enemies) test(e, centerOf(e, tmpV), 0); for (const k of rocks) test(k, k.m.position, .02);
  const pt = at || eye.clone().addScaledVector(ray, 32); return { o, d: pt.clone().sub(o).normalize(), target: best, dist: pt.distanceTo(o), ray, pt };
}
function groundPoint(a) { if (a.target && a.target.g) return a.target.g.position.clone().setY(0); const d = a.ray, eye = camera.position; let dist = d.y < -.03 ? Math.min(30, 1.7 / -d.y * Math.hypot(d.x, d.z)) : 30; const f = new THREE.Vector3(d.x, 0, d.z).normalize(), gp = new THREE.Vector3(eye.x, 0, eye.z).addScaledVector(f, Math.max(1.5, dist)), r = Math.hypot(gp.x, gp.z); if (r > ARENA - 1) gp.multiplyScalar((ARENA - 1) / r); return gp; }

// ------------------------------------------------------------------ sihir
let handV = { x: 0, y: 0, z: 0 }, cutPos = null, mv = 0, mvC = 0, mvCT = 0, yawV = 0, pitchS = 0, vigK = 0, rightSpeed = 0, prevRC = null, curPose = 'none', chargeFx = null, poorT = 0, ballKeyT = 0;
const cutCv = $('cut'), cutCx = cutCv.getContext('2d'), balls = { fx: null, prev: new THREE.Vector3(), has: false }, diag = { pose: 'none', speed: 0, peak: 0, up: 0, ball: 'idle', fist: false };
const newCast = () => { G.stats.casts++; return { hit: false }; };
function startCharge(spell) {
  const g = new THREE.Group(), col = SPELL_COL[spell], orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.05, 1), addM(col, .9)), halo = new THREE.Mesh(new THREE.IcosahedronGeometry(.09, 1), addM(col, .25)); g.add(orb, halo); camera.add(g); // tanpa PointLight: jumlah lampu berubah = semua shader dikompilasi ulang (tersendat)
  if (spell === 'spear') { const sp = vfx.makeThunderSpear(); sp.g.scale.setScalar(.36); sp.g.position.z = -.12; sp.g.rotation.y = Math.PI; g.add(sp.g); g.userData.spear = sp; }
  if (spell === 'sun') { const mk = vfx.makeSunMarker(), cl = vfx.makeSunColumn(1.3); scene.add(mk.g, cl.g); g.userData.marker = mk; g.userData.column = cl; }
  chargeFx = { g, spell, orb, halo, prev: 0, pulse: 0 };
}
function endCharge() { if (!chargeFx) return; const u = chargeFx.g.userData; if (u.marker) drop(u.marker.g); if (u.column) drop(u.column.g); drop(chargeFx.g); chargeFx = null; }
function wasteCharge() { if (chargeFx) { caster.reset(); endCharge(); sfx.charge(null); } }
function fireShot(kind, a, mesh, vis, o) { mesh.position.copy(a.o); mesh.lookAt(a.o.clone().add(a.d)); scene.add(mesh); shots.push({ g: mesh, vis, dir: a.d.clone(), target: a.target, kind, hit: new Set(), t: 0, rb: vfx.makeRibbon({ color: SPELL_COL[kind], hot: '#ffffff', life: .4, halfW: .1, cap: 36 }), ...o }); }
function release(spell, charge) {
  const S = SPELLS[spell], a = aim(spell), pw = clamp(charge, .2, 1.5), cast = newCast(); G.mana = Math.max(0, G.mana - S.mana);
  vfx.spawnOut(a.o, LITE ? 10 : 22, 3.2 + pw * 1.2, VC[spell], VC[spell + 'Hot'], { life: .35, drag: 3.5, s0: .035 }); sfx.cast(spell); G.kick = Math.max(G.kick, .016); hud.say(''); did(spell);
  if (spell === 'wind') { const n = mods.twin ? [0, -.16, .16] : [0]; for (const off of n) { const bl = vfx.makeWindBlade(pw), q = off ? { ...a, target: null, d: a.d.clone().applyAxisAngle(Yup, off) } : a; fireShot('wind', q, bl.g, bl, { speed: 36, life: 1.1, dmg: (2 + pw * 1.6) * (off ? .6 : 1), cast }); } }
  if (spell === 'spear') { const sp = vfx.makeThunderSpear(); fireShot('spear', a, sp.g, sp, { speed: 54, life: 1.1, dmg: 8 + pw * 1.5, cast }); }
  if (spell === 'sun') { const gp = chargeFx && chargeFx.g.userData.target ? chargeFx.g.userData.target.clone() : groundPoint(a), cl = vfx.makeSunColumn(1.9 * mods.sunR / 3.2); cl.g.position.copy(gp); scene.add(cl.g); strikes.push({ cl, at: gp, t: 0, delay: mods.sunDelay, done: false, dmg: 11 + pw * 2, cast }); vfx.spawnInward(gp.clone().setY(.4), 3.2, VC.sun, VC.sunHot, LITE ? 14 : 34, .5); }
  if (spell === 'frost') { const c = new THREE.Vector3(P.x, 0, P.z), nv = vfx.makeFrostNova(mods.frostR); nv.g.position.copy(c); scene.add(nv.g); novas.push({ nv, t: 0, life: .9 }); vfx.spawnOut(c.clone().setY(.4), LITE ? 20 : 46, 9, VC.frost, VC.frostHot, { life: .9, grav: 2, drag: 1.6, s0: .06, up: 2 }); area(c, mods.frostR, 3 + pw, { kind: 'frost', slow: mods.frostT, push: 2.6, cast }); for (const k of rocks.slice()) if (Math.hypot(k.m.position.x - c.x, k.m.position.z - c.z) < mods.frostR) breakRock(k); shake(.25); }
}
function resetMoves() { latch.reset(); ball.reset(); cleave.reset(); pun.reset(); shX.reset(); shY.reset(); circ.reset(); caster.reset(); endCharge(); sfx.charge(null); G.freeze = false; cutPos = null; slash = null; endBall(); cutCx.clearRect(0, 0, cutCv.width, cutCv.height); handV = { x: 0, y: 0, z: 0 }; balls.has = false; ballKeyT = 0; }
function endBall() { if (!balls.fx) return; balls.fx.g.visible = false; balls.fx = null; balls.lock = null; }
function nearestInReach(r = MOVES.reach) { let b = null, bd = 1e9; for (const e of enemies) { if (e.state === 'spawn' || !inPunchReach(P.x, P.z, P.yaw, e.g.position.x, e.g.position.z, e.r * (e.F.boss ? 1.6 : 1), { ...MOVES, reach: r })) continue; const d = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z); if (d < bd) { bd = d; b = e; } } return b; }
function doPunch(sp, e) {
  const c = newCast(), dir = new THREE.Vector3(e.g.position.x - P.x, 0, e.g.position.z - P.z).normalize(), at = centerOf(e, new THREE.Vector3()).addScaledVector(dir, -.6 * e.sc); sfx.punch(); impact('punch', at, false, true); shake(.28); hitStop(.07); G.kick = .02; hud.say(''); did('punch');
  if (!e.F.boss) { e.g.position.x += dir.x * 1.3; e.g.position.z += dir.z * 1.3; if (e.state === 'attack' && !e.dealt) { endAttack(e, 1.6); const s = toScreen(at); if (s) hud.num('DIPATAHKAN', 'crit', s[0], s[1] - 40); } } damage(e, (1.6 + Math.min(1.5, (sp - MOVES.punchSpeed) * .6)) * mods.punch, { kind: 'punch', cast: c });
}
function demoPunch() { if (punchT > 0 || G.freeze || !unlocked.includes('punch')) return; punchT = .32; const e = nearestInReach(3); if (e) { wasteCharge(); doPunch(2.2, e); } else hud.say('Pukulan: dekati golem dulu'); }
// --- bola elemen
const ballCost = (k) => Math.round(BALLS[k].mana * mods.ballCost);
/** Tiga elemen berjejer melingkar di depan pemain; yang terpilih besar di depan. Dibuat sekali lalu dipakai ulang (tidak tersendat). */
const ORB = { x: 0, y: -.2, z: -1.15, R: .24 };
function orbRig() {
  if (balls.rig) return balls.rig; const g = new THREE.Group(), vis = ELEMENTS.map((k) => { const v = vfx.makeElementBall(k), h = new THREE.Group(); h.add(v.g); g.add(h); return { v, h }; });
  const ring = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 48), addM('#ffffff', 0)); g.add(ring); camera.add(g); g.visible = false; return (balls.rig = { g, vis, ring, a: 0, from: 0, to: 0, k: 1, ringT: 1, grow: 0 });
}
function startBall(kind) {
  const r = orbRig(), i = ELEMENTS.indexOf(kind); Object.assign(r, { a: i, from: i, to: i, k: 1, ringT: 0, grow: 0 }); r.ring.material.color.set(SPELL_COL[kind]); r.g.visible = true; balls.fx = { g: r.g, kind }; balls.lock = null; r.g.position.set(ORB.x, ORB.y, ORB.z);
  vfx.spawnInward(camera.localToWorld(tmpW.copy(r.g.position)), .5, VC[kind], VC[kind + 'Hot'], LITE ? 8 : 20, .3); hud.say(inp.src === 'cam' ? `${BALLS[kind].name} · miringkan = ganti, telapak ke depan = tembak` : `${BALLS[kind].name} · lepas = tembak`);
}
function drawOrb(dt) {
  const r = balls.rig, f = balls.fx; if (!r || !f) return; const N = ELEMENTS.length, hx = handR.seen ? clamp(handR.J[9].x, -.6, .6) : 0, hy = handR.seen ? clamp(handR.J[9].y + .2, -.4, .4) : 0, fk = 1 - Math.exp(-dt / .09);
  r.g.position.x += (ORB.x + hx * .12 - r.g.position.x) * fk; r.g.position.y += (ORB.y + hy * .12 + Math.sin(G.t * 2.4) * .012 - r.g.position.y) * fk; r.grow = Math.min(1, r.grow + dt / .24); r.k = Math.min(1, r.k + dt / .42);
  const e = r.k - 1, turnK = 1 + 2.3 * e * e * e + 1.3 * e * e, pre = inp.src === 'cam' ? ball.tilt * .3 : 0; r.pre = (r.pre || 0) + (pre - (r.pre || 0)) * fk; r.a = r.from + (r.to - r.from) * turnK + (r.k >= 1 ? r.pre : 0); // putaran sedikit melewati lalu kembali
  const pop = r.grow < 1 ? 1 + 2.7 * Math.pow(r.grow - 1, 3) + 1.7 * Math.pow(r.grow - 1, 2) : 1, spinK = Math.sin(Math.min(1, r.k) * Math.PI);
  r.vis.forEach(({ v, h }, i) => { const a = (i - r.a) * 2 * Math.PI / N, front = Math.pow((Math.cos(a) + 1) / 2, 1.6); h.position.set(Math.sin(a) * ORB.R * (1 + spinK * .25), .05 * (1 - front) + spinK * .05 * Math.sin(a), (Math.cos(a) - 1) * ORB.R * .7); h.scale.setScalar(Math.max(.001, (.028 + .077 * front) * pop * (1 + spinK * .18 * front))); h.rotation.z = spinK * (1 - front) * 2.4; if (front > .15 || !LITE || frameCount % 3 === i) v.update(G.wt + i, front > .9 ? .3 : 0); });
  r.ringT = Math.min(1, r.ringT + dt / .38); r.ring.visible = r.ringT < 1; r.ring.scale.setScalar(.06 + .22 * (1 - Math.pow(1 - r.ringT, 3))); r.ring.material.opacity = .85 * (1 - r.ringT);
  if (handR.seen && Math.random() < (LITE ? .3 : .7)) { const from = camera.localToWorld(palmC(tmpW)), to = camera.localToWorld(tmpD.copy(r.g.position)), L = .32; vfx.pool.spawn({ x: from.x, y: from.y, z: from.z, vx: (to.x - from.x) / L, vy: (to.y - from.y) / L, vz: (to.z - from.z) / L, life: L, s0: .022, s1: .006, c0: VC[f.kind + 'Hot'], c1: VC[f.kind] }); } // aliran tenaga dari telapak ke bola
}
function switchBall(kind) {
  const r = balls.rig, old = balls.fx.kind; r.from = r.a; r.to += 1; r.k = 0; r.ringT = 0; r.pre = 0; r.ring.material.color.set(SPELL_COL[kind]); balls.fx.kind = kind; sfx.swap(kind);
  const c = camera.localToWorld(tmpW.copy(r.g.position)); vfx.spawnOut(c, LITE ? 8 : 18, 1.8, VC[old], VC[old + 'Hot'], { life: .35, drag: 3, s0: .03 }); vfx.spawnInward(c, .45, VC[kind], VC[kind + 'Hot'], LITE ? 10 : 24, .32); hud.say(BALLS[kind].name);
}
function nextElement() { if (!unlocked.includes('ball')) return; const k = ball.next(); if (balls.fx) switchBall(k); else { sfx.swap(); hud.say(`${BALLS[k].name} siap`); } }
// Tiap elemen punya kecepatan, ukuran, dan jejak sendiri: api lambat-berat, air sedang, petir kilat
const FLY = { fire: { speed: 20, size: .42, dmg: 4 }, water: { speed: 32, size: .34, dmg: 2 }, bolt: { speed: 62, size: .27, dmg: 3 } };
/** Bidik otomatis: golem di depan pandangan; yang sedang menyerang diutamakan, dan sasaran tidak meloncat-loncat. */
function aimBall() {
  if (aimOverride) return { ...aimOverride, target: null, dist: 30, ray: aimOverride.d }; camera.updateMatrixWorld(); const eye = camera.position, ray = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), o = camera.localToWorld(balls.rig ? balls.rig.g.position.clone() : new THREE.Vector3(ORB.x, ORB.y, ORB.z)); let best = null, bs = 1e9, at = null;
  const test = (e, c, max, bonus) => { const v = tmpD.copy(c).sub(eye), d = v.length(); if (d > 46) return; const ang = v.angleTo(ray); if (ang > max) return; const q = ang + d * .012 - bonus - (e === balls.lock ? .12 : 0); if (q < bs) { bs = q; best = e; at = c.clone(); } };
  for (const e of enemies) test(e, centerOf(e, tmpV), .8, e.state === 'attack' ? .15 : 0); for (const k of rocks) test(k, k.m.position, .3, -.1); balls.lock = best;
  const pt = at || eye.clone().addScaledVector(ray, 32); return { o, d: pt.clone().sub(o).normalize(), target: best, dist: pt.distanceTo(o), ray, pt };
}
function ballTrail(kind) {
  const rb = (o) => vfx.makeRibbon({ color: SPELL_COL[kind], hot: '#ffffff', cap: 48, soft: true, ...o }), side = new THREE.Vector3(), upv = new THREE.Vector3(), p = new THREE.Vector3(); let n = 0, acc = 0;
  const axes = (d) => { side.crossVectors(d, Yup); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); upv.crossVectors(side, d).normalize(); }, tick = (dt, rate) => { acc += dt * rate * (LITE ? .4 : 1); const k = Math.floor(acc); acc -= k; return Math.min(k, 8); };
  if (kind === 'fire') { const a = rb({ color: '#ff5a12', hot: '#ffc14a', life: .6, halfW: .42 }), b = rb({ color: '#ffb52e', life: .36, halfW: .2 }); return { rbs: [a, b], step(q, d, t, dt) { vfx.pushRibbon(a, q, t); vfx.pushRibbon(b, q, t); vfx.emitTrail(q, tick(dt, 110), VC.fire, VC.fireHot, .26, .6); } }; }
  if (kind === 'bolt') { const a = rb({ color: '#cdd6ff', life: .28, halfW: .09 }), b = rb({ color: '#5f6bff', life: .36, halfW: .16 }); return { rbs: [a, b], step(q, d, t, dt) { axes(d); n++; const z = (n & 1 ? 1 : -1) * rnd(.08, .26); vfx.pushRibbon(a, p.copy(q).addScaledVector(side, z).addScaledVector(upv, rnd(-.18, .18)), t); vfx.pushRibbon(b, p.copy(q).addScaledVector(side, -z * .8).addScaledVector(upv, rnd(-.2, .2)), t); vfx.emitTrail(q, tick(dt, 80), VC.bolt, VC.boltHot, .2, .22); } }; }
  const a = rb({ color: '#1f8dff', life: .5, halfW: .17 }), b = rb({ color: '#39b8ff', life: .5, halfW: .13 }); return { rbs: [a, b], step(q, d, t, dt) { axes(d); const w = t * 17; vfx.pushRibbon(a, p.copy(q).addScaledVector(side, Math.cos(w) * .27).addScaledVector(upv, Math.sin(w) * .27), t); vfx.pushRibbon(b, p.copy(q).addScaledVector(side, -Math.cos(w) * .27).addScaledVector(upv, -Math.sin(w) * .27), t); const k = tick(dt, 60); if (k) vfx.spawnOut(q, k, .9, VC.water, VC.waterHot, { life: .55, grav: 6, drag: .8, s0: .05 }); } };
}
function throwBall(kind) {
  const a = aimBall(), cast = newCast(), F = FLY[kind], pw = 1.1; G.mana = Math.max(0, G.mana - ballCost(kind)); hud.say(''); sfx.cast(kind); did('ball'); G.kick = .02;
  const g = new THREE.Group(), vis = vfx.makeElementBall(kind); vis.g.scale.setScalar(.105); vis.g.rotation.x = -Math.PI / 2; g.add(vis.g); g.position.copy(a.o); g.lookAt(a.o.clone().add(a.d)); scene.add(g); vfx.spawnOut(a.o, LITE ? 10 : 24, 3, VC[kind], VC[kind + 'Hot'], { life: .3, drag: 3.5, s0: .035 });
  shots.push({ g, vis, dir: a.d.clone(), target: a.target, kind, hit: new Set(), t: 0, trail: ballTrail(kind), home: 13, size: F.size, speed: F.speed, life: 50 / F.speed, dmg: F.dmg, cast, wet: kind === 'water' ? 6 : 0, onHit: (e, at) => ballHit(kind, e, at, pw, cast) });
}
function ballHit(kind, e, at, pw, cast) {
  if (kind === 'fire') { area(at, 3.4 * pw, 3 * pw, { kind, burn: 3, cast }); shake(.3); }
  if (kind === 'bolt') { let from = e, left = 3; const used = new Set([e]); while (left-- > 0) { let n = null, bd = 9; for (const q of enemies) { if (used.has(q)) continue; const d = Math.hypot(q.g.position.x - from.g.position.x, q.g.position.z - from.g.position.z); if (d < bd) { bd = d; n = q; } } if (!n) break; used.add(n); const b = centerOf(n, new THREE.Vector3()); zap(centerOf(from, new THREE.Vector3()), b); damage(n, 2.5, { kind, cast }); vfx.spawnOut(b, 8, 4, VC.bolt, VC.boltHot, { life: .3 }); from = n; } }
  if (kind === 'water') { area(at, 3 * pw, 1.2, { kind, wet: 6, slow: 1.2, push: 1.4, cast }); for (const q of enemies) if (q.wet > 0) q.burn = 0; vfx.spawnOut(at, LITE ? 10 : 24, 4, VC.water, VC.waterHot, { life: .6, grav: 5, drag: 1.2, s0: .06 }); }
}
function zap(a, b) { for (let i = 0; i <= 12; i++) { const f = i / 12; vfx.emitTrail(tmpW.set(a.x + (b.x - a.x) * f + rnd(-.25, .25), a.y + (b.y - a.y) * f + rnd(-.25, .25), a.z + (b.z - a.z) * f + rnd(-.25, .25)), 2, VC.bolt, VC.boltHot, .04, .25); } }
// --- Cleave: titik layar dalam ruang aspek (x = ndcX * aspek)
const _sp = new THREE.Vector3(); function screenOf(w) { _sp.copy(w).project(camera); return { x: _sp.x * camera.aspect, y: _sp.y, z: _sp.z }; }
function freezeOn() { G.freeze = true; wasteCharge(); endBall(); ball.reset(); sfx.freeze(); hud.say(inp.src === 'cam' ? 'Cubit, tarik garis, lepas' : PHONE ? 'Geser jari di layar untuk menebas' : 'Tahan klik, tarik garis, lepas'); ptr.x = ptr.y = 0; ptr.down = false; keys.delete('Mouse'); if (ptr.look !== null) ptr.look = null; }
function freezeOff() { G.freeze = false; cutPos = null; hud.say(''); }
let slash = null;
function cleaveFire(a, b) {
  G.mana = Math.max(0, G.mana - CL.mana); freezeOff(); const cast = newCast(); sfx.slash(); did('cleave'); camera.updateMatrixWorld();
  const eye = camera.getWorldPosition(new THREE.Vector3()), ray = (p) => new THREE.Vector3(p.x / camera.aspect, p.y, .5).unproject(camera).sub(eye).normalize(), n = new THREE.Vector3().crossVectors(ray(a), ray(b)).normalize(); let cut = 0;
  for (const e of enemies.slice()) { const c = screenOf(centerOf(e, tmpV)), rad = Math.min(.9, 3.2 * e.sc / Math.max(1.5, eye.distanceTo(e.g.position))); if (Math.abs(c.z) > 1) continue; if (cutHits(c, rad * .9, a, b)) { cut++; splitGolem(e, n, eye, cast); } }
  for (const k of rocks.slice()) { const c = screenOf(k.m.position); if (Math.abs(c.z) < 1 && cutHits(c, .15, a, b)) breakRock(k); }
  slash = { a, b, t: 0 }; shake(.3); hitStop(.09); hud.say(cut > 1 ? `${cut} terbelah sekaligus` : '');
}
function splitGolem(e, n, eye, cast) {
  const pos = e.g.position.clone(), ry = e.g.rotation.y, sc = e.sc, kind = e.kind; damage(e, e.big ? mods.cleaveDmg : 99, { kind: 'cleave', cast }); if (enemies.includes(e)) { impact('wind', centerOf(e, new THREE.Vector3()), true, true); return; }
  const di = dying.indexOf(e); if (di >= 0) dying.splice(di, 1); drop(e.g, false);
  for (const sign of [1, -1]) {
    const gm = buildGolem({ kind }), g = gm.root; g.scale.setScalar(sc); g.position.copy(pos); g.rotation.y = ry; scene.add(g); g.updateMatrixWorld(true);
    const nk = n.clone().multiplyScalar(-sign), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(nk, eye), lpl = pl.clone().applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert());
    g.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.clippingPlanes = [pl]; o.material.side = THREE.DoubleSide; } });
    gm.apply(deathPose(0)); gm.shadow.visible = false; halves.push({ g, gm, pl, lpl, v: nk.clone().multiplyScalar(2.6).add(new THREE.Vector3(0, 2.2, 0)), spin: sign * rnd(.6, 1.4), t: 0 });
  }
}
function updateHalf(h, dt) {
  h.t += dt; h.v.y -= 11 * dt; h.g.position.addScaledVector(h.v, dt); if (h.g.position.y < 0) { h.g.position.y = 0; h.v.y *= -.2; h.v.x *= .6; h.v.z *= .6; } if (h.g.position.y > .05) h.g.rotation.z += h.spin * dt;
  h.g.updateMatrixWorld(true); h.pl.copy(h.lpl).applyMatrix4(h.g.matrixWorld); // bidang potong dikunci ke belahan
  { const e = Math.min(1, h.t / .7) ** 2, D = deathPose(.65); h.gm.apply({ ...deathPose(0), alx: D.alx * e, arx: D.arx * e, alz: .6 * e, arz: .6 * e, ale: -.8 * e, are: -.8 * e, llh: -.7 * e, lrh: -.5 * e, llk: 1.1 * e, lrk: e }); } // lengan & kaki terkulai
  if (h.t > 1.1) { const o = Math.max(0, 1 - (h.t - 1.1) / .6); h.g.traverse((m) => { if (m.isMesh && m.material) { m.material.transparent = true; m.material.opacity = o; } }); } if (h.t > 1.7) { drop(h.g, false); halves.splice(halves.indexOf(h), 1); }
}
function drawCut(dt) {
  if (!G.freeze && !slash) { if (cutCv.dirty) { cutCx.clearRect(0, 0, cutCv.width, cutCv.height); cutCv.dirty = false; } return; } cutCv.dirty = true;
  const W = cutCv.width, H = cutCv.height, c = cutCx, px = (p) => [(p.x / camera.aspect * .5 + .5) * W, (.5 - p.y * .5) * H]; c.clearRect(0, 0, W, H); c.lineCap = 'round';
  const seg = (a, b, w, col) => { const [x1, y1] = px(a), [x2, y2] = px(b); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  if (G.freeze) { c.fillStyle = 'rgba(70,110,200,.2)'; c.fillRect(0, 0, W, H); const pt = cutPos || (inp.src === 'demo' && !PHONE ? ptr : null), f = cleave.left / CL.maxFreeze;
    if (pt) { const [x, y] = px(pt); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 18, 0, 7); c.stroke(); c.strokeStyle = '#ffce54'; c.beginPath(); c.arc(x, y, 18, -Math.PI / 2, -Math.PI / 2 + 6.283 * f); c.stroke(); } if (cleave.a && cleave.b) { seg(cleave.a, cleave.b, 14, 'rgba(120,200,255,.35)'); seg(cleave.a, cleave.b, 3, '#fff'); } }
  if (slash) { slash.t += dt; const k = 1 - slash.t / .28; if (k <= 0) slash = null; else { c.shadowColor = '#9fe8ff'; c.shadowBlur = 24; seg(slash.a, slash.b, 12 * k + 2, `rgba(255,255,255,${k})`); c.shadowBlur = 0; } }
}

function handleCaster(dt) {
  const t = G.t, demo = inp.src === 'demo', okHand = !!(inp.right && t - inp.rightT < HOLD), has = (k) => unlocked.includes(k); let pose = 'none';
  if (demo) { pose = 'open'; for (const [k, p] of KEYPOSE) if (keys.has(k)) { pose = p; break; } } else if (okHand) { pose = classifyRight(inp.right.w, curPose); if (isPalmUp(inp.right.w, ball.state !== 'idle')) pose = 'ballup'; }
  curPose = pose; const rc = inp.right ? palmCenter(inp.right.img) : null;
  if (rc && prevRC && dt > 0) rightSpeed = rightSpeed * .6 + (Math.hypot(rc.x - prevRC.x, rc.y - prevRC.y) / dt) * .4; else rightSpeed *= .8; prevRC = rc;
  if (!demo && handR.seen && dt > 0) { const j = handR.J[9]; if (balls.has) { const f = (k) => handV[k] * .5 + (j[k] - balls.prev[k]) / dt * .5; handV = { x: f('x'), y: f('y'), z: f('z') }; } balls.prev.copy(j); balls.has = true; } else { handV = { x: 0, y: 0, z: 0 }; balls.has = false; } // depan = -z
  const speed3 = handSpeed(handV), rawFist = !demo && pose === 'spear', fist = latch.filter(rawFist, dt); // kepalan sisa setelah lempar/pukul diabaikan sampai tangan dibuka sekali
  Object.assign(diag, { pose, speed: speed3, peak: Math.max(diag.peak * Math.exp(-dt / 1.2), speed3), up: okHand && !demo ? palmUpScore(inp.right.w) : 0, ball: ball.state, fist: rawFist });

  { // Cleave (membekukan dunia)
    const pinch = demo ? ptr.down && G.freeze : okHand && isPinch(inp.right.w, cleave.a != null); let pp = null; if (demo) pp = { x: ptr.x, y: ptr.y }; else if (handR.seen) { const q = screenOf(camera.localToWorld(tmpW.copy(handR.J[4]).add(handR.J[8]).multiplyScalar(.5))); pp = { x: q.x, y: q.y }; } // tepat di jari yang terlihat
    if (G.freeze && pp && (pinch || !demo)) cutPos = pp;
    for (const e of cleave.update({ point: has('cleave') && pose === 'point' && cleave.state === 'idle' && ball.state === 'idle', pinch, pos: pp, lost: !okHand, fist, mana: G.mana, dt })) { if (e.type === 'enter') freezeOn(); if (e.type === 'fire') cleaveFire(e.a, e.b); if (e.type === 'cancel') { freezeOff(); hud.say(`Cleave batal: ${e.reason}`); sfx.fizzle(); } if (e.type === 'short') hud.say('Terlalu pendek, tarik lebih jauh'); }
    if (G.freeze) return;
  }
  if (!demo) { const near = nearestInReach(), ph = pun.update(fist && okHand && has('punch'), handV, dt, !!near); if (ph && near) { wasteCharge(); if (balls.fx) { endBall(); ball.reset(); } doPunch(ph.speed, near); latch.arm(); } }

  // --- bola elemen
  const palmUp = has('ball') && pose === 'ballup' && okHand && !fist, costOk = G.mana >= ballCost(ball.element) ? 100 : 0;
  if (demo) { if (palmUp) { ballKeyT += dt; if (ballKeyT > .2 && !balls.fx && costOk) { wasteCharge(); startBall(ball.element); sfx.grab(); } } else { if (balls.fx) { throwBall(balls.fx.kind); endBall(); } else if (ballKeyT > 0 && ballKeyT <= .2) nextElement(); ballKeyT = 0; } }
  else { let spin = okHand && handR.seen ? !!(shX.update(handR.J[9].x, t) | shY.update(handR.J[9].y, t)) : false;
    if (ball.state !== 'idle' && okHand && handR.seen) { if (circ.update(handR.J[9].x, handR.J[9].y, dt)) spin = true; } else circ.reset();
    for (const e of ball.update({ palmUp, normal: okHand ? palmNormal(inp.right.w) : null, fist: rawFist && okHand, spin, fw: -handV.z * MOVES.fwWeight, mana: costOk, dt })) {
      if (e.type === 'spawn') { wasteCharge(); startBall(e.element); sfx.grab(); } if (e.type === 'switch') switchBall(e.element);
      if (e.type === 'fire') { throwBall(e.element); endBall(); } if (e.type === 'cancel') { endBall(); hud.say(e.reason === 'mana' ? 'Mana kurang' : ''); sfx.fizzle(); } } }
  drawOrb(dt);

  // --- sihir tahan-lepas
  const cp = ball.state !== 'idle' || balls.fx || (pose === 'spear' && latch.on) || !has(pose) ? 'none' : pose;
  const need = pose === 'ballup' ? 'ball' : pose === 'point' ? 'cleave' : pose, cost = has(need) ? costOf(need) : 0; if (cost && G.mana < cost && !chargeFx && !balls.fx) { poorT += dt; if (poorT > .25 && poorT - dt <= .25) { hud.noMana(); sfx.noMana(); hud.say('Mana kurang'); } } else poorT = 0;
  for (const e of caster.update(cp, dt, G.mana, { speed: demo ? 0 : rightSpeed })) { if (e.type === 'start') startCharge(e.spell); if (e.type === 'release') { release(e.spell, e.charge); endCharge(); if (e.spell === 'spear') latch.arm(); } if (e.type === 'cancel') { endCharge(); sfx.fizzle(); hud.say('Tahan sedikit lebih lama'); } }
  if (chargeFx) {
    const f = chargeFx, min = SPELLS[f.spell].minCharge, ch = chargeState(caster.charge, min), u = f.g.userData; f.g.position.copy(handR.J[9]).add(tmpV.set(0, .02, -.06)); sfx.charge(ch.level);
    if (u.spear) { if (!demo) { const sd = aimSpear(handR.J).dir; f.g.quaternion.setFromUnitVectors(tmpV.set(0, 0, -1), tmpD.set(sd.x, sd.y, sd.z)); } u.spear.update(t); }
    camera.localToWorld(tmpW.copy(f.g.position)); const sc = vfx.spawnCount(LITE ? ch.rate * .45 : ch.rate, dt, f.carry || 0); f.carry = sc.carry; vfx.spawnInward(tmpW, .22 + ch.level * .2, VC[f.spell], VC[f.spell + 'Hot'], sc.n, .4);
    if (crossedReady(f.prev, caster.charge, min)) { f.pulse = 1; sfx.ready(); hud.say(demo ? 'Lepas!' : f.spell === 'spear' ? 'Hentakkan atau buka tangan' : 'Buka jari untuk melepas'); vfx.spawnOut(tmpW, LITE ? 8 : 16, 1.6, VC[f.spell], VC[f.spell + 'Hot'], { life: .3, drag: 4, s0: .03 }); }
    f.prev = caster.charge; f.pulse = Math.max(0, f.pulse - dt * 4); const base = .3 + ch.level * .35 + f.pulse * .3 + Math.sin(t * 20) * .04; f.orb.scale.setScalar(base); f.halo.scale.setScalar(base * (.75 + f.pulse * .5)); f.halo.material.opacity = .1 + ch.level * .12 + f.pulse * .3;
    if (u.marker) { const gp = groundPoint(aim('sun')); if (u.target) gp.lerp(u.target, .6); u.target = gp; u.marker.g.position.copy(gp).setY(.09); u.marker.update(t, ch.level); u.marker.g.scale.setScalar(mods.sunR); u.column.g.position.copy(gp); u.column.set(.12 + ch.level * .2); }
  }
}
const costOf = (k) => (k === 'ball' ? ballCost(ball.element) : k === 'cleave' ? CL.mana : SPELLS[k] ? SPELLS[k].mana : 0);

// ------------------------------------------------------------------ alur permainan
function clearWorld() { for (const e of enemies.splice(0)) { if (e.tele) e.tele.off(); drop(e.g, false); } dying.splice(0).forEach((e) => drop(e.g, false)); halves.splice(0).forEach((h) => drop(h.g, false)); rocks.splice(0).forEach((k) => { k.tele.off(); scene.remove(k.m); }); shots.splice(0).forEach((s) => { for (const q of s.trail ? s.trail.rbs : [s.rb]) vfx.dropRibbon(q); drop(s.g); }); strikes.splice(0).forEach((s) => drop(s.cl.g)); novas.splice(0).forEach((n) => drop(n.nv.g)); fxs.splice(0).forEach((f) => { scene.remove(f.m); f.m.material.dispose(); }); vfx.clear(); }
const show = (id) => { for (const s of ['menu', 'boon', 'pause', 'settings', 'over']) $(s).hidden = s !== id; };
function startGame(src, practice = false) {
  inp.src = src; unlock(); resetMoves(); clearWorld(); keys.clear(); mv = mvC = 0; yawV = 0;
  Object.assign(G, { practice, mode: 'play', phase: '', hp: 100, mana: 100, score: 0, wave: 0, kills: 0, freeze: false, queue: [], owned: {}, plan: null, inv: 0, stop: 0, slowmo: 0, shake: 0, stats: { casts: 0, hits: 0, hurt: 0, t: 0 }, lost: 0, won: false, endless: false }); setBoons(); combo.reset();
  Object.assign(P, { x: 0, z: 0, yaw: 0, pitch: 0 }); inp.left = inp.right = inp.face = null; unlocked = practice ? [...ORDER] : unlockedAt(1); hud.unlock(unlocked); hud.lesson(null); hud.say('');
  show(null); hud.el.hud.hidden = false; $('diag').hidden = !(practice && src === 'cam'); $('pipBox').hidden = src !== 'cam'; document.body.className = src === 'cam' ? 'cam' : PHONE ? 'touch' : ''; look.cfg.maxRate = LOOK.maxRate * SET.sens; world.setTime('pagi', true); lockMouse();
  if (src === 'cam') calib(); else begin();
}
function calib() { Object.assign(G, { mode: 'calib', calibT: 0, calib: [] }); hud.toast('Hadap lurus ke layar', 'Angkat kedua tangan supaya terlihat', 2600); }
function calibrate(dt) {
  const f = inp.face, ok = f && G.t - inp.faceT < .3; if (ok) { G.calibT += dt; G.calib.push({ ...f }); } hud.say(ok ? `Menandai arah lurus… ${Math.max(1, Math.ceil(2 - G.calibT))}` : 'Wajahmu belum terlihat kamera');
  if (G.calibT >= 2 && look.calibrate(G.calib)) { hud.say(''); sfx.done(); G.mode = 'play'; if (G.phase) countdown(); else begin(); }
}
function setBoons() { mods = modsFrom(G.owned); CL.maxFreeze = CLEAVE.maxFreeze + mods.freeze; }
let lessons = [], lesI = 0, lesT = 0, lesDone = 0, lesYaw = 0, lesMove = 0;
const BODY = { look: { name: 'Menoleh', how: { cam: 'Menoleh sedikit ke kiri atau kanan untuk berputar.', touch: 'Geser jari di sisi kanan layar.', key: 'Gerakkan mouse. Klik layar bila kursor terlihat.' }, tip: 'Dongak dan tunduk juga terbaca' }, walk: { name: 'Berjalan', how: { cam: 'Tangan kiri terbuka ke kamera = maju. Punggung tangan = mundur.', touch: 'Geser jari di sisi kiri layar.', key: 'W A S D.' }, tip: 'Mundur untuk menghindari bantingan' } };
const HOW = { wind: 'Tahan klik kiri, lalu lepas.', punch: 'Dekati golem, tekan Spasi.', spear: 'Tahan 2 sampai menyala, lalu lepas.', ball: 'Tahan 6, lepas = tembak. Q = ganti elemen.', frost: 'Tahan 4, lalu lepas.', sun: 'Tahan 3 sambil membidik, lalu lepas.', cleave: 'Tekan 5. Tahan klik, tarik garis, lepas.' }, HOWT = { punch: 'Dekati golem, ketuk tombol Pukulan.', ball: 'Tahan tombolnya, lepas = tembak. Ketuk cepat = ganti elemen.', cleave: 'Ketuk tombolnya, lalu geser jari di layar.' };
function lessonInfo(k) { const w = inp.src === 'cam' ? 'cam' : PHONE ? 'touch' : 'key', b = BODY[k]; if (b) return { name: b.name, how: b.how[w], tip: b.tip }; const m = MOVES_INFO[k]; return { name: m.name, how: w === 'cam' ? m.how : w === 'touch' ? HOWT[k] || 'Tahan tombolnya, lalu lepas.' : HOW[k], tip: m.tip }; }
function showLesson() { const k = lessons[lesI]; lesT = 0; lesDone = 0; lesYaw = 0; lesMove = 0; hud.lesson(k, { ...lessonInfo(k), i: lesI, n: lessons.length }); }
function did(k) { if (G.phase === 'lesson' && !lesDone && lessons[lesI] === k) { lesDone = .9; hud.lessonDone(); sfx.done(); const s = store.get('seen', []); if (!s.includes(k)) store.set('seen', [...s, k]); } }
function stepLesson(dt) {
  lesT += dt; if (!lesDone && !G.practice && lesT > 30) { hud.toast('Lanjut dulu, bisa dicoba nanti', '', 1300); lesDone = .1; } if (lesDone) { lesDone -= dt; if (lesDone <= 0) { lesDone = 0; lesI++; if (lesI < lessons.length) showLesson(); else endLessons(); } } if (lesYaw > .7) did('look'); if (lesMove > 2.2) did('walk');
  const k = lessons[lesI]; if (!G.practice && k && !BODY[k] && enemies.length < (k === 'punch' ? 1 : 3)) practiceFoe(k === 'punch' ? 5 : rnd(8, 12), rnd(-.5, .5));
}
function practiceFoe(d, a) { const y = P.yaw + a, p = { x: P.x - Math.sin(y) * d, z: P.z - Math.cos(y) * d }; const r = Math.hypot(p.x, p.z); if (r > ARENA - 3) { p.x *= (ARENA - 3) / r; p.z *= (ARENA - 3) / r; } return spawnEnemy(Math.random() < .2 && G.practice ? 'big' : 'golem', p); }
function endLessons() { hud.lesson(null); if (G.practice) { G.phase = 'free'; hud.toast('Latihan bebas', 'Mana tidak habis. Jeda untuk keluar.', 2600); return; } for (const e of enemies.splice(0)) { chunks(e.g.position, '#8a90a0', 6, 3); drop(e.g, false); } G.mana = 100; ready(); }
function begin() { if (G.practice) { lessons = ['look', 'walk', ...ORDER]; lesI = 0; G.phase = 'lesson'; for (let i = 0; i < 4; i++) practiceFoe(9 + i * 2, (i - 1.5) * .4); showLesson(); } else nextWave(); }
function nextWave() {
  G.wave++; G.plan = wavePlan(G.wave); G.queue = []; unlocked = unlockedAt(G.wave); world.setTime(timeFor(G.wave)); const seen = store.get('seen', []), fresh = newAt(G.wave); hud.unlock(unlocked, G.wave > 1 ? fresh : []);
  lessons = [...(G.wave === 1 ? ['look', 'walk'] : []), ...fresh].filter((k) => !seen.includes(k)); lesI = 0; if (lessons.length) { G.phase = 'lesson'; if (G.wave > 1) { hud.toast('Sihir baru', MOVES_INFO[lessons[0]].name, 1700); sfx.pick(); } showLesson(); } else ready();
}
function ready() { G.phase = 'ready'; G.readyT = 2.2; hud.toast(`Gelombang ${G.wave}`, G.plan.title, 2000, G.plan.boss ? 'danger' : ''); sfx.wave(); }
function waveClear() {
  G.phase = 'clear'; G.clearT = 2; sfx.clear(); G.hp = Math.min(mods.maxHp, G.hp + 20); G.mana = 100; const bonus = 50 * G.wave; G.score += bonus; rocks.slice().forEach((k) => breakRock(k));
  hud.toast('Gelombang selesai', `+${bonus} skor · +20 nyawa`, 1900);
}
function openBoons() {
  const opts = rollBoons(G.owned, unlocked); if (!opts.length) { nextWave(); return; } G.mode = 'boon'; resetMoves(); hud.say(''); if (locked()) document.exitPointerLock(); show('boon'); $('boonHint').textContent = inp.src === 'cam' ? 'Arahkan tangan ke kartu dan tahan.' : PHONE ? 'Ketuk satu kartu.' : 'Klik kartu, atau tekan 1, 2, 3.'; const box = $('boonCards'); box.textContent = '';
  for (const k of opts) { const B = BOONS[k], n = G.owned[k] || 0, b = document.createElement('button'); b.className = 'boonCard'; b.type = 'button'; for (const [tag, cls, tx] of [['span', 'ic', B.icon], ['b', '', B.name], ['span', '', B.text], ['em', '', n ? `Punya ${n} dari ${B.max}` : B.max > 1 ? `Bisa ditumpuk ${B.max} kali` : '']]) { const q = document.createElement(tag); q.className = cls; q.textContent = tx; b.appendChild(q); }
    b.onclick = () => { if (G.mode !== 'boon') return; G.owned[k] = n + 1; const m0 = mods.maxHp; setBoons(); G.hp = Math.min(mods.maxHp, G.hp + (mods.maxHp - m0)); sfx.pick(); show(null); G.mode = 'play'; lockMouse(); nextWave(); }; box.appendChild(b); }
}
function finish(won) {
  G.won = won; G.mode = 'over'; resetMoves(); hud.lesson(null); hud.say(''); if (locked()) document.exitPointerLock(); hud.el.hud.hidden = true; (won ? sfx.win : sfx.lose)(); const s = G.stats, best0 = store.get('best', 0), cleared = won ? G.wave : G.wave - 1; if (G.score > best0) store.set('best', G.score); store.set('bestWave', Math.max(store.get('bestWave', 0), cleared));
  $('grade').textContent = grade({ cleared, hurt: s.hurt, casts: s.casts, hits: s.hits, won: won || G.endless }); $('over-title').textContent = won ? 'Padang selamat' : 'Kamu tumbang'; $('over-sub').textContent = won ? 'Kedua Raja Golem sudah runtuh.' : `Gelombang ${G.wave}: ${G.plan.title}`; $('final').textContent = G.score.toLocaleString('id-ID'); $('best').textContent = Math.max(best0, G.score).toLocaleString('id-ID') + (G.score > best0 && best0 ? ' baru' : ''); $('st-kill').textContent = G.kills; $('st-combo').textContent = combo.best; $('st-acc').textContent = Math.round(s.casts ? s.hits / s.casts * 100 : 0) + '%'; $('st-time').textContent = `${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}`; $('endless').hidden = !won; setTimeout(() => { if (G.mode === 'over') show('over'); }, won ? 900 : 700);
}
let pausedFrom = 'play';
function pause(why = '') { if (G.mode !== 'play' && G.mode !== 'calib') return; pausedFrom = G.mode; G.mode = 'pause'; sfx.charge(null); keys.clear(); ptr.down = false; if (locked()) document.exitPointerLock(); $('pauseWhy').textContent = why || (inp.src === 'cam' ? 'Arahkan tangan ke tombol dan tahan untuk memilih.' : ''); $('recal').hidden = inp.src !== 'cam'; show('pause'); }
function resume() { if (G.mode !== 'pause') return; show(null); G.lost = 0; if (pausedFrom === 'calib') { G.mode = 'calib'; return; } if (inp.src === 'cam') countdown(); else { G.mode = 'play'; lockMouse(); } }
function countdown() { G.mode = 'count'; G.cntT = 3; G.cntN = 4; }
function toMenu() { resetMoves(); clearWorld(); hud.lesson(null); hud.el.hud.hidden = true; G.mode = 'menu'; G.phase = ''; G.plan = null; handL.set(null); handR.set(null); if (locked()) document.exitPointerLock(); show('menu'); menuScene(); }
function menuScene() { world.setTime('senja', true); Object.assign(P, { x: 0, z: 6, yaw: 0, pitch: .02 }); const b = store.get('best', 0); $('bestLine').textContent = b ? `Rekor ${b.toLocaleString('id-ID')} · ${store.get('bestWave', 0)} gelombang selesai` : ''; const w = innerWidth > innerHeight ? 3.4 : 0; spawnEnemy('big', { x: w, z: -3 }); spawnEnemy('golem', { x: w + 3.4, z: -6 }); spawnEnemy('runner', { x: w - 2, z: -.5 }); G.menuT = 0; }

function movePlayer(dt) {
  const t = G.t, y0 = P.yaw, x0 = P.x, z0 = P.z; let jl = null, jr = null, lm = { move: 0 }, side = 0;
  if (inp.src === 'cam') { const r = look.update(inp.face && t - inp.faceT < .5 ? inp.face : null, dt); yawV += (r.yawRate - yawV) * (1 - Math.exp(-dt / .18)); P.yaw += yawV * dt; pitchS += (r.pitch - pitchS) * (1 - Math.exp(-dt / .14)); P.pitch = pitchS; }
  else {
    yawV = 0; if (keys.has('ArrowLeft')) P.yaw += 1.9 * dt; if (keys.has('ArrowRight')) P.yaw -= 1.9 * dt; const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - ptr.sy; side = clamp((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + ptr.sx, -1, 1); lm.move = f < 0 ? f * .7 : f; punchT = Math.max(0, punchT - dt);
    const FI = { index: false, middle: false, ring: false, pinky: false }, p = curPose, pk = Math.sin(clamp(1 - punchT / .32, 0, 1) * Math.PI) * (punchT > 0 ? 1 : 0), bob = Math.sin(t * 1.6) * .008;
    const L = synthHand({ side: 'left', mx: .2, palmToCamera: f >= 0, cy: .68 + bob, tilt: 12, ext: f ? {} : FI }), R = synthHand({ side: 'right', mx: .8 - pk * .18, cy: .64 - bob - pk * .1, tilt: p === 'ballup' ? 60 : 30, palmToCamera: p !== 'ballup', scale: 1 + pk * .9, pinch: p === 'wind' || p === 'sun' || p === 'frost' ? p : null, ext: p === 'spear' || punchT > 0 ? FI : p === 'point' ? { middle: false, ring: false, pinky: false } : {} });
    inp.left = { img: L.img, w: L.w }; inp.right = { img: R.img, w: R.w }; inp.leftT = inp.rightT = t;
  }
  const okL = inp.left && t - inp.leftT < (inp.src === 'cam' ? HOLD : .1), okR = inp.right && t - inp.rightT < HOLD; if (inp.src === 'cam' && okL) lm = leftMove(inp.left.img, inp.left.w);
  if (okL) jl = rigJoints(inp.left.img, inp.left.w); if (okR) jr = rigJoints(inp.right.img, inp.right.w); handL.set(jl, dt); handR.set(jr, dt);
  if (inp.src === 'demo') mv += (lm.move - mv) * (1 - Math.exp(-dt / .09)); // kiri tak terlihat → berhenti; perintah harus stabil ±0,15 dtk
  else if (!okL) { mvC = 0; mvCT = 0; mv += (0 - mv) * (1 - Math.exp(-dt / .12)); } else { if (Math.abs(lm.move - mvC) < .5) mvCT = 0; else { mvCT += dt; if (mvCT >= .15) { mvC = lm.move; mvCT = 0; } } mv += (mvC - mv) * (1 - Math.exp(-dt / .22)); }
  const sp = G.freeze ? 0 : 5, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); P.x += (fx * mv - fz * side * .8) * sp * dt; P.z += (fz * mv + fx * side * .8) * sp * dt; world.resolve(P, .45);
  for (const e of enemies) { const dx = P.x - e.g.position.x, dz = P.z - e.g.position.z, d = Math.hypot(dx, dz), m = e.r * .8 + .35; if (d < m && d > 1e-3) { P.x += dx / d * (m - d); P.z += dz / d * (m - d); } } // tidak bisa menembus golem
  const rr = Math.hypot(P.x, P.z); if (rr > ARENA - 1.5) { P.x *= (ARENA - 1.5) / rr; P.z *= (ARENA - 1.5) / rr; } lesYaw += Math.abs(wrap(P.yaw - y0)); lesMove += Math.hypot(P.x - x0, P.z - z0);
}
function stepShots(dt) {
  for (const s of shots.slice()) {
    s.life -= dt; s.t += dt; s.vis.update(G.wt); let dead = s.life <= 0; const T = s.target, tp = T && (T.g ? (enemies.includes(T) ? centerOf(T, tmpD) : null) : rocks.includes(T) ? tmpD.copy(T.m.position) : null); if (tp) { tp.sub(s.g.position).normalize(); if (tp.dot(s.dir) > (s.home ? -.2 : .3)) s.dir.lerp(tp, Math.min(1, dt * (s.home || 7))).normalize(); } else if (s.home && T) { s.target = null; let bd = 9; for (const e of enemies) { const d = centerOf(e, tmpD).distanceTo(s.g.position); if (d < bd && tmpD.sub(s.g.position).normalize().dot(s.dir) > .2) { bd = d; s.target = e; } } } if (s.size) s.vis.g.scale.setScalar(.105 + (s.size - .105) * Math.min(1, s.t / .16)); // mengikuti sasaran yang terkunci
    const n = Math.max(1, Math.ceil(s.speed * dt / .8)); for (let i = 0; i < n && !dead; i++) { s.g.position.addScaledVector(s.dir, s.speed * dt / n); const q = s.g.position; if (q.y < .1) { dead = true; if (s.onHit || s.kind === 'spear') { impact(s.kind, q.clone().setY(.2), false); if (s.kind === 'spear') area(q, mods.spearR, 4, { kind: 'spear', cast: s.cast }); if (s.kind === 'fire') area(q, 2.8, 2.5, { kind: 'fire', burn: 3, cast: s.cast }); } break; }
      for (const k of rocks.slice()) if (k.m.position.distanceTo(q) < 1.1) { breakRock(k); if (!G.practice) G.score += 5; if (s.cast && !s.cast.hit) { s.cast.hit = true; G.stats.hits++; } if (s.kind !== 'wind') dead = true; }
      for (const e of enemies.slice()) { if (s.hit.has(e)) continue; const c = e.g.position, dy = q.y - c.y; if (Math.hypot(c.x - q.x, c.z - q.z) < e.r * .85 + .45 && dy < 2.6 * e.sc + .3) { s.hit.add(e); const at = q.clone(); impact(s.kind, at, s.kind === 'spear' || s.kind === 'fire'); damage(e, s.dmg, { kind: s.kind, cast: s.cast, wet: s.wet }); if (s.kind === 'spear') { area(at, mods.spearR, 4, { kind: 'spear', cast: s.cast }); shake(.3); dead = true; break; } if (s.onHit) { s.onHit(e, at); dead = true; break; } } } }
    s.g.lookAt(tmpV.copy(s.g.position).add(s.dir)); if (s.trail) s.trail.step(s.g.position, s.dir, G.wt, dt); else { vfx.pushRibbon(s.rb, s.g.position, G.wt); vfx.emitTrail(s.g.position, LITE ? 1 : 2, VC[s.kind], VC[s.kind + 'Hot'], s.kind === 'spear' ? .12 : .18, .3); } if (dead) { for (const q of s.trail ? s.trail.rbs : [s.rb]) vfx.dropRibbon(q); drop(s.g); shots.splice(shots.indexOf(s), 1); }
  }
  for (const s of strikes.slice()) { s.t += dt; const k = clamp(s.t / s.delay, 0, 1); if (!s.done) { s.cl.set(.3 + k * .7); if (Math.random() < .6) vfx.spawnInward(tmpV.copy(s.at).setY(.3), 2.4 - k * 1.4, VC.sun, VC.sunHot, 1, .45); if (s.t >= s.delay) { s.done = true; s.hitT = s.t; area(s.at, mods.sunR, s.dmg, { kind: 'sun', push: .8, cast: s.cast }); impact('sun', tmpD.copy(s.at).setY(.6).clone(), true); chunks(s.at, '#c98a3a', 14, 6); shake(.5); } } else { const q = (s.t - s.hitT) / .5; s.cl.set(Math.max(0, 1 - q)); if (q >= 1) { drop(s.cl.g); strikes.splice(strikes.indexOf(s), 1); } } }
  for (const h of halves.slice()) updateHalf(h, dt); for (const n of novas.slice()) { n.t += dt; const k = clamp(n.t / n.life, 0, 1); n.nv.set(k, k < .55 ? 1 : 1 - (k - .55) / .45); if (n.t >= n.life) { drop(n.nv.g); novas.splice(novas.indexOf(n), 1); } }
}
let heartT = 0;
function tick(dt) {
  movePlayer(dt); handleCaster(dt); if (G.mode !== 'play') return; const w = G.freeze ? 0 : G.wd; G.inv = Math.max(0, G.inv - w); if (G.phase === 'fight') { G.stats.t += w; combo.update(w); }
  G.mana = G.practice || G.phase === 'lesson' ? 100 : Math.min(100, G.mana + mods.regen * w);
  if (G.phase === 'lesson') stepLesson(dt); if (G.phase === 'ready' && (G.readyT -= w) <= 0) { G.phase = 'fight'; G.queue = [...G.plan.foes]; G.spawnT = 0; }
  if (G.phase === 'fight') { if (G.queue.length && enemies.length < 9 && (G.spawnT -= w) <= 0) { spawnEnemy(G.queue.shift()); G.spawnT = G.plan.gap * (inp.src === 'cam' ? 1.3 : 1) * (enemies.length < 2 ? .5 : 1); } if (!G.queue.length && !enemies.length && G.mode === 'play') waveClear(); }
  if (G.phase === 'clear' && (G.clearT -= w) <= 0) { if (G.wave === FINAL_WAVE && !G.endless) finish(true); else openBoons(); }
  if (G.practice && enemies.length < 5 && (G.spawnT -= w) <= 0) { practiceFoe(rnd(7, 16), rnd(-.9, .9)); G.spawnT = .8; }
  if (w) { for (const e of enemies.slice()) updateGolem(e, w); stepRocks(w); } if (G.mode !== 'play') return;
  if (G.hp < mods.maxHp * .3 && (heartT -= dt) <= 0) { sfx.heart(); heartT = .95; }
  if (inp.src === 'cam') { const L = G.t - inp.leftT > 1, R = G.t - inp.rightT > 1, F = G.t - inp.faceT > 1.2, cw = hud.el.camWarn, m = L && R ? 'Angkat kedua tangan' : R ? 'Tangan kanan tak terlihat' : F ? 'Wajah tak terlihat' : L ? 'Tangan kiri tak terlihat' : ''; if (cw.textContent !== m) { cw.textContent = m; cw.hidden = !m; } G.lost = L && R && F ? G.lost + dt : 0; if (G.lost > 3) pause('Kamu keluar dari pandangan kamera.'); }
}
function updateHud(dt) {
  const left = G.queue.length + enemies.length, boss = enemies.find((e) => e.F.boss); hud.bars({ hp: G.hp, maxHp: mods.maxHp, mana: G.mana, score: G.score, title: G.practice ? 'Latihan' : G.plan ? `${G.wave}. ${G.plan.title}` : '', left: G.phase === 'fight' ? (boss ? '' : `${left} golem lagi`) : '', combo: combo.n, mult: combo.mult, comboLeft: combo.left, boss, cost: costOf, active: G.freeze ? 'cleave' : balls.fx ? 'ball' : chargeFx ? chargeFx.spell : null, charge: chargeFx ? Math.min(1, caster.charge / Math.max(.6, SPELLS[chargeFx.spell].minCharge * 2)) : 1 }, dt); hud.stepNums(dt);
  const th = []; for (const e of enemies) { if (e.dummy) continue; const p = e.g.position, a = relAng(p.x, p.z), hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect); if (Math.abs(a) > hf * .92) th.push({ ang: a, hot: e.state === 'attack', d: Math.hypot(p.x - P.x, p.z - P.z) }); } th.sort((a, b) => b.hot - a.hot || a.d - b.d); hud.threat(th.slice(0, 5));
  const k = chargeFx ? chargeFx.spell : balls.fx ? 'ball' : 'wind', on = handR.seen && !G.freeze; if (on) { const a = aim(k), s = toScreen(a.pt); if (s) { crossP.x += (s[0] - crossP.x) * Math.min(1, dt * 22); crossP.y += (s[1] - crossP.y) * Math.min(1, dt * 22); } hud.cross(crossP.x, crossP.y, !!a.target, !!s); } else hud.cross(crossP.x, crossP.y, false, false);
  if (!$('diag').hidden && frameCount % 6 === 0) $('diag').textContent = `pose ${diag.pose}\ntelapak ke atas ${diag.up.toFixed(2)} (masuk 0.60)\nkecepatan ${diag.speed.toFixed(2)} puncak ${diag.peak.toFixed(2)} (ambang ${MOVES.throwSpeed})\nbola ${diag.ball} ${ball.element} miring ${ball.tilt.toFixed(2)} · kunci ${latch.on ? 'ya' : 'tidak'}`;
}
const crossP = { x: innerWidth / 2, y: innerHeight / 2 };

// ------------------------------------------------------------------ kursor tangan: semua layar bisa dipilih tanpa mendekati perangkat
const cur = { x: innerWidth / 2, y: innerHeight / 2, el: null, t: 0, block: null }, curEl = $('cursor');
function handCursor(dt) {
  const active = inp.src === 'cam' && ['menu', 'boon', 'pause', 'over'].includes(G.mode), h = active ? (G.t - inp.rightT < .4 ? inp.right : G.t - inp.leftT < .4 ? inp.left : null) : null; curEl.hidden = !h; if (!h) { if (cur.el) cur.el.classList.remove('aimed'); cur.el = null; return; }
  const c = palmCenter(h.img), k = 1 - Math.exp(-dt / .09); cur.x += (clamp((c.x - .2) / .6, 0, 1) * innerWidth - cur.x) * k; cur.y += (clamp((c.y - .25) / .5, 0, 1) * innerHeight - cur.y) * k; curEl.style.transform = `translate(${cur.x}px,${cur.y}px)`;
  const at = document.elementFromPoint(cur.x, cur.y); let b = at && at.closest('button');
  if (!b) { let bd = innerHeight * .22; for (const q of document.querySelectorAll('.screen:not([hidden]) button')) { if (!q.offsetParent) continue; const r = q.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - cur.x, 0, cur.x - r.right), Math.max(r.top - cur.y, 0, cur.y - r.bottom)); if (d < bd) { bd = d; b = q; } } } // magnet: tombol terdekat, tangan tidak perlu tepat
  if (b !== cur.el) { if (cur.el) cur.el.classList.remove('aimed'); cur.el = b; cur.t = 0; if (b !== cur.block) cur.block = null; if (b) b.classList.add('aimed'); } if (b && b !== cur.block) { cur.t += dt; if (cur.t > 1.15) { cur.block = b; cur.t = 0; b.classList.remove('aimed'); sfx.tap(); b.click(); } } curEl.style.setProperty('--d', b && b !== cur.block ? (cur.t / 1.15).toFixed(2) : 0);
}

// ------------------------------------------------------------------ loop
function resize() { const w = innerWidth, h = innerHeight; cutCv.width = w; cutCv.height = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1 ? 82 : 68; camera.updateProjectionMatrix(); RIG.spanX = 1.5 * clamp(w / h / 1.35, .45, 1); vfx.setViewport(h * renderer.getPixelRatio(), camera.fov); }
addEventListener('resize', resize); resize();
let last = performance.now(), slowT = 0, okT = 0;
function adapt(raw) { if (raw > .25 || G.mode !== 'play') return; if (raw > 1 / 42) { slowT += raw; okT = 0; } else { okT += raw; if (okT > .5) slowT = Math.max(0, slowT - raw); } if (slowT > 2.5 && pxr > .6) { pxr = Math.max(.6, pxr * .82); renderer.setPixelRatio(pxr); resize(); slowT = 0; } } // turunkan resolusi bila perangkat tidak kuat
function frame(now) {
  requestAnimationFrame(frame); if (!botRun) step(now);
}
let botRun = false; // tes: bot menjalankan step() sendiri tanpa menggambar
function step(now) {
  frameCount++; const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now; G.t += dt; adapt(raw);
  let ts = 1; if (G.slowmo > 0) { G.slowmo -= dt; ts = .3; } if (G.stop > 0) { G.stop -= dt; ts = .04; } const run = G.mode !== 'pause' && G.mode !== 'boon' && G.mode !== 'count'; G.wd = run && !G.freeze ? dt * ts : 0; G.wt += G.wd; // G.wd = waktu dunia
  readCam(now); if (G.mode === 'calib') calibrate(dt); else if (G.mode === 'play') tick(dt); else if (G.mode === 'count') { G.cntT -= dt; const n = Math.ceil(G.cntT); if (n !== G.cntN) { G.cntN = n; if (n > 0) { hud.toast(String(n), '', 700); sfx.count(false); } else { sfx.count(true); G.mode = 'play'; } } }
  const wd = G.freeze ? 0 : G.wd;
  if (G.mode === 'menu') { G.menuT += dt; P.yaw = Math.sin(G.menuT * .12) * .09; for (const e of enemies) updateGolem(e, dt); } if (G.mode === 'over') for (const e of enemies) updateGolem(e, wd);
  for (const e of dying.slice()) { e.st += wd; e.gm.apply(deathPose(e.st)); e.gm.tint({ flash: 0, ice: 0, glow: 0 }); e.gm.shadow.material.opacity = Math.max(0, .28 * (1 - e.st / DEATH_T)); if (e.st >= DEATH_T) { drop(e.g, false); dying.splice(dying.indexOf(e), 1); } }
  if (wd) { stepShots(wd); stepDebris(wd); } vfx.update(wd, G.wt); for (const f of fxs.slice()) { f.life -= wd; f.m.scale.addScalar(f.grow * wd); f.m.material.opacity = clamp(f.life / f.t0, 0, 1) * f.k; if (f.life <= 0) { scene.remove(f.m); f.m.material.dispose(); fxs.splice(fxs.indexOf(f), 1); } }
  G.kick *= Math.exp(-dt * 9); camera.rotation.set(P.pitch + G.kick, P.yaw, 0); camera.position.set(P.x, 1.7, P.z); if (G.shake > 0) { G.shake = Math.max(0, G.shake - dt); const a = G.shake * .09; camera.position.x += rnd(-a, a); camera.position.y += rnd(-a, a); }
  world.update(dt, G.wt, camera); { const v = clamp(Math.abs(mv) * .3 + Math.abs(yawV) * .35, 0, .6); vigK += (v - vigK) * (1 - Math.exp(-dt / .25)); $('vig').style.opacity = inp.src === 'cam' ? vigK.toFixed(2) : 0; }
  if (!botRun) renderer.render(scene, camera); if (G.mode === 'play') updateHud(dt); drawCut(dt); handCursor(dt); if (inp.src === 'cam' && !hud.el.hud.hidden && frameCount % 2 === 0) drawPip();
}
const PB = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
function drawPip() {
  const cv = $('pip'), c = cv.getContext('2d'), w = cv.width, h = cv.height; c.save(); c.translate(w, 0); c.scale(-1, 1); c.drawImage(video, 0, 0, w, h); c.restore(); c.fillStyle = 'rgba(16,32,24,.28)'; c.fillRect(0, 0, w, h); c.lineWidth = 3; c.lineCap = 'round';
  for (const [q, tt, col] of [[inp.left, inp.leftT, '#9ad86a'], [inp.right, inp.rightT, '#ffce54']]) if (q && G.t - tt < .4) { c.strokeStyle = col; c.beginPath(); for (const [a, b] of PB) { c.moveTo((1 - q.img[a].x) * w, q.img[a].y * h); c.lineTo((1 - q.img[b].x) * w, q.img[b].y * h); } c.stroke(); }
}

// ------------------------------------------------------------------ layar & tombol
async function startCam(practice) { unlock(); if (cam.stream && cam.stream.active && handsM) { startGame('cam', practice); return; } const r = await askCamera({ session: cam, afterOpen: async () => { await loadModels(); try { lowLightTune(cam.stream.getVideoTracks()[0]); } catch {} } }); startGame(r === 'ok' ? 'cam' : 'demo', practice); }
$('go-cam').onclick = () => startCam(false); $('go-demo').onclick = () => startGame('demo'); $('go-practice').onclick = () => startCam(true);
$('btn-pause').onclick = () => pause(); $('resume').onclick = resume; $('quit').onclick = toMenu; $('recal').onclick = () => { show(null); calib(); }; $('again').onclick = () => startGame(inp.src, false); $('to-menu').onclick = toMenu; $('lesson-skip').onclick = () => { if (G.phase === 'lesson' && !lesDone) { const s = store.get('seen', []), k = lessons[lesI]; if (!s.includes(k)) store.set('seen', [...s, k]); lesDone = .01; } };
$('endless').onclick = () => { G.endless = true; G.won = false; show(null); hud.el.hud.hidden = false; G.mode = 'play'; lockMouse(); openBoons(); };
let setFrom = 'menu'; const openSet = (from) => { setFrom = from; $('set-vol').value = getVolume(); $('set-sens').value = SET.sens; $('set-shake').checked = SET.shake; $('set-tut').checked = !store.get('seen', []).length; show('settings'); }; $('open-set').onclick = () => openSet('menu'); $('pause-set').onclick = () => openSet('pause');
function closeSet() { show(setFrom); } $('set-close').onclick = closeSet; $('set-vol').oninput = (e) => { setVolume(+e.target.value); unlock(); }; $('set-vol').onchange = () => sfx.ready(); $('set-sens').oninput = (e) => { SET.sens = +e.target.value; store.set('sens', SET.sens); look.cfg.maxRate = LOOK.maxRate * SET.sens; }; $('set-shake').onchange = (e) => { SET.shake = e.target.checked; store.set('shake', SET.shake); }; $('set-tut').onchange = (e) => store.set('seen', e.target.checked ? [] : ['look', 'walk', ...ORDER]);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause('Permainan dijeda saat kamu pindah tab.'); });
function prewarm() { // kompilasi shader semua efek di awal supaya sihir pertama tidak tersendat
  const g = new THREE.Group(); g.add(vfx.makeWindBlade().g, vfx.makeThunderSpear().g, vfx.makeSunColumn().g, vfx.makeSunMarker().g, vfx.makeFrostNova(1).g, ...['fire', 'bolt', 'water'].map((k) => vfx.makeElementBall(k).g)); scene.add(g); renderer.compile(scene, camera); scene.remove(g); }
menuScene(); orbRig().g.visible = true; prewarm(); orbRig().g.visible = false; requestAnimationFrame(frame);
if (Q.has('debug')) window.__game = { bot(on) { botRun = on; last = 0; }, step, KEY: keys, demoPunch, nextElement, fire(spell, o, d, ch = 1) { aimOverride = { o: o.clone(), d: d.clone().normalize() }; try { release(spell, ch); } finally { aimOverride = null; } }, vfx, renderer, enemies, dying, shots, rocks, strikes, novas, halves, G, P, inp, look, caster, ball, balls, cleave, latch, hud, world, startGame, pause, resume, finish, openBoons, ready, waveClear, toMenu, damage, aim, handL, handR, camera, scene, synthHand, diag, screenOf, resetMoves, throwBall, doPunch, cleaveFire, nearestInReach, spawnEnemy, keys, get mods() { return mods; }, get pose() { return curPose; }, get mv() { return mv; }, get pxr() { return pxr; }, get lesson() { return lessons[lesI]; } };
