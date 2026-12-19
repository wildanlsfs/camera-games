// vfx.js - lapisan THREE untuk efek sihir: satu sistem partikel (Points, aditif, 1 draw call), pita trail, dan objek sihir.
import * as THREE from 'three';
import { createRing, fillRibbon, createPool, spawnCount } from './vfx-core.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const hex = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const PARTICLE_VS = `
attribute vec3 aColor; attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vC; varying float vA;
void main(){ vC=aColor; vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(1.0, aSize*uScale/-mv.z); gl_Position=projectionMatrix*mv; }`;
const PARTICLE_FS = `
varying vec3 vC; varying float vA;
void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d)*2.0; if(r>1.0) discard; float core=pow(1.0-r,2.2); gl_FragColor=vec4(vC*(0.55+core*1.3), vA*(0.25+0.75*core)); }`;
const RIBBON_VS = `
attribute float aAlpha; attribute float aSide; varying float vA; varying float vS;
void main(){ vA=aAlpha; vS=aSide; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const RIBBON_FS = `
uniform vec3 uColor; uniform vec3 uHot; varying float vA; varying float vS;
void main(){ float e=1.0-abs(vS); float edge=smoothstep(0.0,1.0,1.0-abs(vS)*0.0); vec3 c=mix(uColor,uHot,vA*0.8); gl_FragColor=vec4(c, vA); }`;

export function createVfx(scene, camera, { lite = false, renderer = null } = {}) {
  const MAXP = lite ? 700 : 1800;
  const pool = createPool(MAXP);
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(MAXP * 3), col = new Float32Array(MAXP * 3), size = new Float32Array(MAXP), alp = new Float32Array(MAXP);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1).setUsage(THREE.DynamicDrawUsage));
  const pmat = new THREE.ShaderMaterial({ vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 400 } } });
  const points = new THREE.Points(geo, pmat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);

  // ---------------------------------------------------------------- pita trail
  const ribbons = new Set();
  function makeRibbon({ color, hot = '#ffffff', life = 0.5, halfW = 0.12, cap = 40, additive = true }) {
    const ring = createRing(cap), g = new THREE.BufferGeometry();
    const p = new Float32Array(cap * 2 * 3), a = new Float32Array(cap * 2), s = new Float32Array(cap * 2), ix = new Uint16Array((cap - 1) * 6);
    for (let i = 0; i < cap - 1; i++) { const A = i * 2, B = A + 1, C = A + 2, D = A + 3; ix.set([A, B, C, B, D, C], i * 6); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aAlpha', new THREE.BufferAttribute(a, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSide', new THREE.BufferAttribute(s, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uColor: { value: new THREE.Color(color) }, uHot: { value: new THREE.Color(hot) } } });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; scene.add(mesh);
    const r = { ring, g, p, a, s, mesh, life, halfW, alive: true, t0: 0 };
    ribbons.add(r); return r;
  }
  function pushRibbon(r, v, now) { r.ring.push(v.x, v.y, v.z, now); }
  function dropRibbon(r) { r.alive = false; } // berhenti menerima titik; hilang setelah memudar
  const camPos = { x: 0, y: 0, z: 0 };

  // ---------------------------------------------------------------- partikel siap pakai
  const C = { wind: hex('#9dffd0'), windHot: hex('#ffffff'), spear: hex('#ffe45e'), spearHot: hex('#ffffff'), sun: hex('#ffa31a'), sunHot: hex('#fff2b0'), frost: hex('#8fe3ff'), frostHot: hex('#ffffff'), fire: hex('#ff7a1a'), fireHot: hex('#ffe9a0'), bolt: hex('#9db4ff'), boltHot: hex('#ffffff'), water: hex('#4db4ff'), waterHot: hex('#e3f6ff') };
  const sph = () => { const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - u * u); return [r * Math.cos(a), u, r * Math.sin(a)]; };
  /** Tersedot ke titik (center): lahir di bola radius R lalu bergerak ke pusat. */
  function spawnInward(center, R, color, hot, n, life = 0.45) {
    for (let i = 0; i < n; i++) { const d = sph(), rr = R * rnd(0.6, 1), sp = rr / life; pool.spawn({ x: center.x + d[0] * rr, y: center.y + d[1] * rr, z: center.z + d[2] * rr, vx: -d[0] * sp, vy: -d[1] * sp, vz: -d[2] * sp, life, s0: rnd(0.012, 0.03), s1: 0.004, c0: color, c1: hot }); }
  }
  /** Ledakan keluar (pelepasan/dampak). stretch ala bara = kecepatan tinggi + drag. */
  function spawnOut(center, n, speed, color, hot, { life = 0.6, grav = 0, drag = 2.4, s0 = 0.05, up = 0 } = {}) {
    for (let i = 0; i < n; i++) { const d = sph(), sp = speed * rnd(0.35, 1); pool.spawn({ x: center.x, y: center.y, z: center.z, vx: d[0] * sp, vy: d[1] * sp + up, vz: d[2] * sp, life: life * rnd(0.6, 1.1), s0: s0 * rnd(0.6, 1.3), s1: 0.005, drag, grav, c0: hot, c1: color }); }
  }
  /** Partikel di sepanjang jalur (jejak proyektil). */
  function emitTrail(center, n, color, hot, spread = 0.1, life = 0.35) {
    for (let i = 0; i < n; i++) pool.spawn({ x: center.x + rnd(-spread, spread), y: center.y + rnd(-spread, spread), z: center.z + rnd(-spread, spread), vx: rnd(-0.4, 0.4), vy: rnd(-0.2, 0.6), vz: rnd(-0.4, 0.4), life: life * rnd(0.6, 1.1), s0: rnd(0.04, 0.09), s1: 0.005, drag: 2, c0: hot, c1: color });
  }

  // ---------------------------------------------------------------- bentuk objek sihir (low poly, bercahaya, berlapis)
  const mb = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
  /** Wind Cutter: bilah sabit berlapis (inti putih → hijau → halo), tiga pita melengkung, berputar. */
  function makeWindBlade(power = 1) {
    const g = new THREE.Group(), blade = new THREE.Group(); g.add(blade);
    // bulan sabit pipih: sisi cembung ke depan (+z), kedua ujung runcing melengkung ke belakang
    const crescent = (W, H, thick, color, opacity) => {
      const N = 16, pos = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1, k = 1 - u * u;           // k: 1 di tengah, 0 di ujung
        const x = u * W, zo = H * k - H * 0.15 * Math.abs(u), zi = zo - thick * Math.pow(k, 0.7);
        pos.push(x, zo, 0, x, zi, 0);
      }
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      return new THREE.Mesh(geo, mb(color, { opacity, side: THREE.DoubleSide }));
    };
    blade.add(crescent(0.95, 0.55, 0.12, '#ffffff', 1), crescent(1.05, 0.62, 0.3, '#9dffd0', 0.5), crescent(1.2, 0.72, 0.6, '#38d68a', 0.2));
    blade.scale.setScalar(0.8 + power * 0.22);
    blade.rotation.set(0, 0, 0.28);                           // sabit tegak menghadap pemain, miring seperti tebasan
    // garis angin tipis di belakang bilah
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.9 - i * 0.2), mb('#d6fff0', { opacity: 0.4, side: THREE.DoubleSide })); s.rotation.x = Math.PI / 2; s.position.set((i - 1) * 0.45, 0.12, -0.5 - i * 0.12); blade.add(s); }
    return { g, blade, update(t) { blade.rotation.z = 0.28 + Math.sin(t * 12) * 0.05; blade.rotation.y = Math.sin(t * 9) * 0.08; } };
  }
  /** Tombak petir: batang inti, ujung berkilau, cincin pelindung, dan percikan kilat acak (zigzag) di sekelilingnya. */
  function makeThunderSpear() {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 6), mb('#ffffff', { opacity: 1 })); shaft.rotation.x = Math.PI / 2; g.add(shaft);
    const glowSh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.1, 6, 1, true), mb('#ffd84a', { opacity: 0.35 })); glowSh.rotation.x = Math.PI / 2; g.add(glowSh);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 5), mb('#ffffff', { opacity: 1 })); tip.rotation.x = Math.PI / 2; tip.position.z = 1.3; g.add(tip);
    const tipG = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 5), mb('#ffe45e', { opacity: 0.35 })); tipG.rotation.x = Math.PI / 2; tipG.position.z = 1.25; g.add(tipG);
    const rings = []; for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.2 + i * 0.07, 0.012, 3, 12), mb('#fff6b0', { opacity: 0.7 })); r.position.z = -0.4 + i * 0.5; g.add(r); rings.push(r); }
    const bolts = []; for (let i = 0; i < 4; i++) { const pts = new Float32Array(7 * 3), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pts, 3)); const l = new THREE.Line(bg, new THREE.LineBasicMaterial({ color: '#fff6b0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); l.frustumCulled = false; g.add(l); bolts.push({ l, pts }); }
    const light = new THREE.PointLight('#ffe45e', 3.2, 9); g.add(light);
    return { g, update(t) { rings.forEach((r, i) => { r.rotation.z = t * (6 + i * 2); r.scale.setScalar(1 + 0.12 * Math.sin(t * 18 + i)); });
      bolts.forEach((b, k) => { const on = Math.random() < 0.6; b.l.visible = on; if (!on) return; const a0 = Math.random() * 6.28, z0 = rnd(-0.9, 0.9), r0 = rnd(0.12, 0.25); for (let j = 0; j < 7; j++) { const f = j / 6, aa = a0 + f * rnd(-1.2, 1.2); b.pts[j * 3] = Math.cos(aa) * (r0 + f * rnd(0.15, 0.5)); b.pts[j * 3 + 1] = Math.sin(aa) * (r0 + f * rnd(0.15, 0.5)); b.pts[j * 3 + 2] = z0 + f * rnd(-0.5, 0.5); } b.l.geometry.attributes.position.needsUpdate = true; });
      light.intensity = 2.6 + Math.random() * 1.4; } };
  }
  /** Bola elemen (api / petir / air): inti terang + lapisan + bagian khas tiap elemen. Radius ≈ 1.1; skala diatur dari luar. */
  function makeElementBall(kind) {
    const PAL = { fire: ['#ff7a1a', '#ffe9a0', '#ff3d00'], bolt: ['#9db4ff', '#ffffff', '#6a5cff'], water: ['#4db4ff', '#e3f6ff', '#1d7bff'] }[kind];
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), mb(PAL[1], { opacity: 1 })), mid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), mb(PAL[0], { opacity: 0.55 })), halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), mb(PAL[2], { opacity: 0.2 }));
    g.add(core, mid, halo);
    const ex = [], tick = [];
    if (kind === 'fire') {
      for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.8, 5), mb(i % 2 ? '#ffb347' : '#ff5a14', { opacity: 0.65 })); const a = (i / 7) * 6.283, el = 0.35 + (i % 3) * 0.3; c.position.set(Math.cos(a) * 0.7, Math.sin(el) * 0.75, Math.sin(a) * 0.7); c.lookAt(c.position.clone().multiplyScalar(2).add(new THREE.Vector3(0, 1.2, 0))); c.rotateX(Math.PI / 2); g.add(c); ex.push([c, i]); }
      tick.push((t) => ex.forEach(([c, i]) => { const f = 0.8 + 0.4 * Math.abs(Math.sin(t * 13 + i * 1.7)); c.scale.set(1, f, 1); }));
    } else if (kind === 'bolt') {
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.035, 3, 20), mb('#ffffff', { opacity: 0.85 })), r2 = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.03, 3, 20), mb('#b8c6ff', { opacity: 0.7 }));
      r2.rotation.x = 1.2; g.add(r1, r2);
      const bolts = []; for (let i = 0; i < 4; i++) { const pts = new Float32Array(6 * 3), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pts, 3)); const l = new THREE.Line(bg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); l.frustumCulled = false; g.add(l); bolts.push({ l, pts }); }
      tick.push((t) => { r1.rotation.y = t * 5; r1.rotation.z = t * 3; r2.rotation.z = -t * 6; bolts.forEach((b) => { const on = Math.random() < 0.55; b.l.visible = on; if (!on) return; const u = sph(); for (let j = 0; j < 6; j++) { const f = j / 5, r = 0.45 + f * 0.75; b.pts[j * 3] = u[0] * r + rnd(-0.18, 0.18); b.pts[j * 3 + 1] = u[1] * r + rnd(-0.18, 0.18); b.pts[j * 3 + 2] = u[2] * r + rnd(-0.18, 0.18); } b.l.geometry.attributes.position.needsUpdate = true; }); });
    } else {
      const drops = []; for (let i = 0; i < 5; i++) { const d = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), mb('#bfe8ff', { opacity: 0.9 })); g.add(d); drops.push(d); }
      tick.push((t) => drops.forEach((d, i) => { const a = t * (2.2 + i * 0.3) + i * 1.26, tl = i * 0.7; d.position.set(Math.cos(a) * 1.2, Math.sin(a * 0.8 + tl) * 0.55, Math.sin(a) * 1.2); }));
    }
    return { g, kind, core, mid, halo, update(t, boost = 0) { const p = 1 + Math.sin(t * 16) * 0.05 + boost * 0.12; core.scale.setScalar(p); mid.scale.setScalar(p * (1 + Math.sin(t * 11) * 0.04)); halo.scale.setScalar(1 + boost * 0.25); halo.material.opacity = 0.2 + boost * 0.2; tick.forEach((f) => f(t)); } };
  }
  /** Tiang Sunstrike: inti putih panas + selubung jingga + cincin melebar di dasar; opacity dikendalikan dari luar. */
  function makeSunColumn(radius = 1.9) {
    const g = new THREE.Group(), mats = [];
    const col = (r, c, o) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, 46, 10, 1, true), mb(c, { opacity: 0, side: THREE.FrontSide })); m.position.y = 23; g.add(m); mats.push([m.material, o]); return m; };
    col(radius * 0.32, '#ffffff', 1); col(radius * 0.7, '#ffd35a', 0.7); col(radius, '#ff8a1a', 0.4);
    const base = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.5, 18), mb('#ffb02e', { opacity: 0 })); base.rotation.x = -Math.PI / 2; base.position.y = 0.05; g.add(base); mats.push([base.material, 0.6]);
    const light = new THREE.PointLight('#ffb02e', 0, 18); light.position.y = 3; g.add(light);
    return { g, set(k) { mats.forEach(([m, o]) => { m.opacity = k * o; }); light.intensity = k * 9; } };
  }
  /** Penanda bidikan Sunstrike di tanah: cincin ganda berputar berlawanan + rune bintang + titik pusat. */
  function makeSunMarker() {
    const g = new THREE.Group();
    const r1 = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), mb('#ffb02e', { opacity: 0.85, side: THREE.DoubleSide })), r2 = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.6, 6), mb('#fff0b0', { opacity: 0.9, side: THREE.DoubleSide }));
    const star = new THREE.Mesh(new THREE.CircleGeometry(0.5, 4), mb('#ffcf5a', { opacity: 0.35, side: THREE.DoubleSide })), dot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 8), mb('#ffffff', { opacity: 1 }));
    for (const m of [r1, r2, star, dot]) { m.rotation.x = -Math.PI / 2; g.add(m); }
    r2.position.y = 0.01; star.position.y = 0.02; dot.position.y = 0.03;
    return { g, update(t, charge) { r1.rotation.z = t * 1.2; r2.rotation.z = -t * 2.4; star.rotation.z = t * 0.8; const s = 1 + 0.06 * Math.sin(t * 8) + charge * 0.12; g.scale.setScalar(s); } };
  }
  /** Frost Nova: cincin es tiga lapis + kristal yang tumbuh keluar. Dikembangkan dari luar via set(k). */
  function makeFrostNova(radius) {
    const g = new THREE.Group(), shards = [];
    const ringM = (r0, r1, c, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), mb(c, { opacity: o, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.08; g.add(m); return m; };
    const a = ringM(0.9, 1, '#ffffff', 0.9), b = ringM(0.7, 0.9, '#8fe3ff', 0.5), c = ringM(0.0, 0.7, '#bff3ff', 0.18);
    const ang = Array.from({ length: 14 }, (_, i) => (i / 14) * 6.2832);
    ang.forEach((q, i) => { const s = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1, 4), new THREE.MeshLambertMaterial({ color: '#bff3ff', emissive: '#4fb8e0', emissiveIntensity: 0.9, flatShading: true, transparent: true, opacity: 0.95 })); s.userData.q = q; s.userData.h = rnd(1, 1.9); s.userData.d = (i % 2 ? 0.8 : 1); g.add(s); shards.push(s); });
    return { g, set(k, fade) { const e = 1 - Math.pow(1 - k, 3), R = radius * e; a.scale.setScalar(R); b.scale.setScalar(R * 0.96); c.scale.setScalar(R); a.material.opacity = 0.9 * fade; b.material.opacity = 0.5 * fade; c.material.opacity = 0.18 * fade;
      shards.forEach((s) => { const r = R * s.userData.d * 0.95, grow = Math.min(1, k * 2.2) * (0.4 + 0.6 * fade); s.position.set(Math.cos(s.userData.q) * r, s.userData.h * grow * 0.5, Math.sin(s.userData.q) * r); s.scale.set(1, s.userData.h * grow, 1); s.material.opacity = 0.95 * fade; }); } };
  }

  // ---------------------------------------------------------------- loop
  let uScaleW = 400;
  function setViewport(h, fovDeg) { uScaleW = h / (2 * Math.tan((fovDeg * Math.PI) / 360)); pmat.uniforms.uScale.value = uScaleW; }
  function update(dt, now) {
    pool.update(Math.min(dt, 1 / 30));
    const n = pool.fill(pos, col, size, alp);
    geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = geo.attributes.aColor.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aAlpha.needsUpdate = true;
    camera.getWorldPosition(tmpC); camPos.x = tmpC.x; camPos.y = tmpC.y; camPos.z = tmpC.z;
    for (const r of ribbons) {
      r.ring.prune(now, r.life);
      if (!r.alive && r.ring.n < 2) { scene.remove(r.mesh); r.g.dispose(); r.mesh.material.dispose(); ribbons.delete(r); continue; }
      const m = fillRibbon(r.ring, now, r.life, camPos, r.halfW, r.p, r.a, r.s);
      r.g.setDrawRange(0, Math.max(m - 1, 0) * 6); r.g.attributes.position.needsUpdate = r.g.attributes.aAlpha.needsUpdate = r.g.attributes.aSide.needsUpdate = true;
    }
  }
  const tmpC = new THREE.Vector3();
  function clear() { pool.clear(); for (const r of ribbons) { scene.remove(r.mesh); r.g.dispose(); } ribbons.clear(); }
  return { pool, C, makeRibbon, pushRibbon, dropRibbon, spawnInward, spawnOut, emitTrail, spawnCount, makeWindBlade, makeThunderSpear, makeElementBall, makeSunColumn, makeSunMarker, makeFrostNova, setViewport, update, clear, get ribbonCount() { return ribbons.size; } };
}
