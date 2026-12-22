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
    // Sumbu lokal +Y = "ekor" (arah berlawanan gerak). Di tangan ekor menghadap atas; saat dilempar main.js memutar agar ekor di belakang.
    const g = new THREE.Group(), tick = [];
    const solid = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
    const wobbleSphere = (geo, amp, speed) => { const p = geo.attributes.position, base = p.array.slice(); return (t) => { for (let i = 0; i < p.count; i++) { const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2], k = 1 + amp * Math.sin(t * speed + x * 5.1 + y * 4.3 + z * 6.7); p.setXYZ(i, x * k, y * k, z * k); } p.needsUpdate = true; }; };
    let core, halo, mid;
    if (kind === 'fire') {
      core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mb('#ffe9a0', { opacity: .9 })); mid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), mb('#ff8a1f', { opacity: 0.45 })); halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), mb('#ff4d00', { opacity: 0.14 }));
      g.add(core, mid, halo);
      // lidah api: dua lapis kerucut ramping yang meliuk dan berkedip, mengarah ke ekor (+Y)
      const tongues = [];
      for (let i = 0; i < 12; i++) { const outer = i < 7, len = outer ? 1.5 + (i % 3) * .35 : 1.0 + (i % 2) * .3, w = outer ? .34 : .22; const m = new THREE.Mesh(new THREE.ConeGeometry(w, len, 5, 1, true), mb(outer ? (i % 2 ? '#e8661a' : '#d94a10') : '#ffb347', { opacity: outer ? .38 : .5, side: THREE.DoubleSide })); m.geometry.translate(0, len / 2, 0); const holder = new THREE.Group(); holder.add(m); const a = (i / 12) * 6.283; holder.position.set(Math.cos(a) * .3, .12, Math.sin(a) * .3); holder.userData = { a, len, i, tilt: .35 + (i % 3) * .12 }; g.add(holder); tongues.push(holder); }
      tick.push((t) => tongues.forEach((h) => { const { a, i, tilt } = h.userData, s = .78 + .42 * Math.abs(Math.sin(t * 11 + i * 1.9)) + .15 * Math.sin(t * 23 + i); h.scale.set(1, s, 1); h.rotation.set(Math.sin(t * 5 + i) * .22 + Math.cos(a) * tilt, t * 2 + a, Math.sin(a) * tilt + Math.cos(t * 6 + i) * .18); }));
      const em = []; for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(.07, 0), mb('#ffd36b', { opacity: .9 })); g.add(s); em.push(s); }
      tick.push((t) => em.forEach((s, i) => { const k = (t * .9 + i / 6) % 1; s.position.set(Math.sin(i * 2.4 + t) * (.5 + k * .3), .4 + k * 1.8, Math.cos(i * 2.4 + t) * (.5 + k * .3)); s.scale.setScalar(1 - k); s.material.opacity = .9 * (1 - k); }));
    } else if (kind === 'bolt') {
      core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 2), mb('#e8eeff', { opacity: .85 })); mid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 2), mb('#7f96ff', { opacity: 0.4 })); halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), mb('#5a4cff', { opacity: 0.2 }));
      g.add(core, mid, halo);
      const wob = wobbleSphere(mid.geometry, .16, 38); tick.push((t) => wob(t));
      const rings = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(.95 - i * .09, .028, 3, 28), mb(i === 1 ? '#b8c6ff' : '#ffffff', { opacity: .8 })); r.rotation.set(i * 1.05, i * .6, 0); g.add(r); return r; });
      tick.push((t) => rings.forEach((r, i) => { r.rotation.x += .07 + i * .02; r.rotation.y += .05 - i * .03; r.rotation.z -= .04; }));
      // petir bercabang: 7 sambaran bergerigi (10 titik), diacak ~22 kali/detik supaya terlihat menyambar
      const arcs = []; for (let i = 0; i < 7; i++) { const pts = new Float32Array(10 * 3), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pts, 3)); const l = new THREE.Line(bg, new THREE.LineBasicMaterial({ color: i % 2 ? '#ffffff' : '#bcd0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); l.frustumCulled = false; g.add(l); arcs.push({ l, pts, u: sph() }); }
      let acc = 0, last = 0; tick.push((t) => { acc += Math.max(0, t - last); last = t; if (acc < .045) return; acc = 0; arcs.forEach((b) => { const on = Math.random() < .7; b.l.visible = on; if (!on) return; const u = sph(); b.u = u; for (let j = 0; j < 10; j++) { const f = j / 9, r = .35 + f * 1.05, jit = .14 + f * .1; b.pts[j * 3] = u[0] * r + rnd(-jit, jit); b.pts[j * 3 + 1] = u[1] * r + rnd(-jit, jit); b.pts[j * 3 + 2] = u[2] * r + rnd(-jit, jit); } b.l.geometry.attributes.position.needsUpdate = true; }); });
    } else {
      // bola air: tubuh bening bergelombang + kilap + percikan mengorbit + cincin riak
      core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 2), solid('#7cc8ff', .85)); mid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 2), solid('#3fa4ff', .45)); halo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), mb('#1d7bff', { opacity: 0.18 }));
      g.add(core, mid, halo);
      const w1 = wobbleSphere(mid.geometry, .09, 7), w2 = wobbleSphere(core.geometry, .06, 9); tick.push((t) => { w1(t); w2(t + 1); });
      const hl = new THREE.Mesh(new THREE.IcosahedronGeometry(.13, 1), mb('#ffffff', { opacity: .95 })); g.add(hl); tick.push((t) => hl.position.set(-.28 + Math.sin(t * 3) * .03, .3, .34));
      const rip = [0, 1].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, .03, 3, 30), mb('#d9f2ff', { opacity: .6 })); r.rotation.x = Math.PI / 2; g.add(r); return r; });
      tick.push((t) => rip.forEach((r, i) => { const k = (t * .8 + i * .5) % 1; r.scale.setScalar(.7 + k * .7); r.material.opacity = .6 * (1 - k); r.position.y = -.1 + Math.sin(t * 2 + i) * .08; }));
      const drops = []; for (let i = 0; i < 7; i++) { const d = new THREE.Mesh(new THREE.IcosahedronGeometry(.1 + (i % 3) * .035, 0), mb(i % 2 ? '#e3f6ff' : '#8fd3ff', { opacity: .9 })); g.add(d); drops.push(d); }
      tick.push((t) => drops.forEach((d, i) => { const a = t * (2 + i * .25) + i * .9, r = 1.05 + Math.sin(t * 3 + i) * .12; d.position.set(Math.cos(a) * r, Math.sin(a * .7 + i) * .6, Math.sin(a) * r); }));
    }
    return { g, kind, core, mid, halo, update(t, boost = 0) { const p = 1 + Math.sin(t * 16) * 0.05 + boost * 0.12; core.scale.setScalar(p); halo.scale.setScalar(1 + boost * 0.25); tick.forEach((f) => f(t)); } };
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
