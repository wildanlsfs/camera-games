// world.js - padang tempat bermain: langit, cahaya per waktu, tanah, pohon, rumput, kunang-kunang. Semua di-instance.
import * as THREE from 'three';
export const ARENA = 36;
const rnd = (a, b) => a + Math.random() * (b - a);
/** Arena bermain datar (kaki golem selalu menapak); bukit baru naik di luar batas. */
export const heightAt = (x, z) => { const r = Math.hypot(x, z), k = Math.max(0, r - ARENA + 1); return k <= 0 ? 0 : Math.min(9, k * 0.16 * (1 + 0.6 * Math.sin(Math.atan2(z, x) * 5) + 0.3 * Math.sin(Math.atan2(z, x) * 11))); };

// zenit, tengah, cakrawala, kabut, matahari (warna, kuat, posisi), langit-hemi, tanah-hemi, kuat hemi, kunang-kunang
export const TIMES = {
  pagi:  { sky: ['#4f8fe0', '#9fcdf5', '#ffe6bd'], fog: '#e9e6d0', sun: ['#ffd9a0', 2.3, [-26, 18, 12]], hemi: ['#d6e6ff', '#6e8f4a', 0.95], fire: 0.35 },
  siang: { sky: ['#2f78d8', '#79b8f2', '#dff0f7'], fog: '#d5e6ea', sun: ['#fff0cf', 2.6, [-14, 30, 10]], hemi: ['#dcecff', '#7a9a4c', 1.05], fire: 0.15 },
  senja: { sky: ['#3b3f86', '#d9738a', '#ffc27a'], fog: '#e8ab86', sun: ['#ff9a55', 2.5, [-30, 9, 8]], hemi: ['#c9a8d8', '#6b6a44', 0.85], fire: 0.75 },
  malam: { sky: ['#0b1236', '#1f2f66', '#4a5c9a'], fog: '#2f3d70', sun: ['#9fb8ff', 1.5, [18, 24, 14]], hemi: ['#7f95d8', '#2f4a48', 0.95], fire: 1 },
};
export const timeFor = (wave) => { const n = ((wave - 1) % 10) + 1; return n <= 3 ? 'pagi' : n <= 6 ? 'siang' : n <= 9 ? 'senja' : 'malam'; };

export function createWorld(scene, { lite = false, mid = false } = {}) {
  const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
  // ---- langit: kubah gradasi yang menempel ke dunia (cakrawala tetap di cakrawala saat menunduk/mendongak)
  const su = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, star: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: su,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 a,b,c,sunC,sunD; uniform float star; varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.71)))*43758.5); }
      void main(){ vec3 n=normalize(d); float y=max(n.y,0.0); vec3 k=mix(c,b,smoothstep(0.0,0.22,y)); k=mix(k,a,smoothstep(0.18,0.8,y));
        float s=max(dot(n,sunD),0.0); k+=sunC*(pow(s,500.0)*1.4+pow(s,14.0)*0.22);
        vec3 q=n*60.0, g=floor(q); float st=step(0.985,h(g))*smoothstep(0.16,0.03,length(fract(q)-0.5))*smoothstep(0.08,0.35,y); k+=st*star; gl_FragColor=vec4(k,1.0); 
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  scene.fog = new THREE.Fog('#e9e6d0', 26, 96);
  const hemi = new THREE.HemisphereLight('#fff', '#888', 1), sun = new THREE.DirectionalLight('#fff', 2), fill = new THREE.DirectionalLight('#8fb0ff', 0.35); fill.position.set(18, 8, -16); scene.add(hemi, sun, fill);

  // ---- tanah
  { const g = new THREE.RingGeometry(0.001, ARENA + 46, 48, 20), p = g.attributes.position, col = new Float32Array(p.count * 3), A = new THREE.Color('#5f9e4f'), B = new THREE.Color('#8cc163'), C = new THREE.Color('#4f8a46'), D = new THREE.Color('#b59a68'), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y); p.setZ(i, heightAt(x, -y)); const n = (Math.sin(x * 0.21) + Math.cos(y * 0.17) + Math.sin((x + y) * 0.09)) / 3; t.copy(n > 0 ? B : C).lerp(A, 1 - Math.min(1, Math.abs(n) * 1.6)); if (r < 7) t.lerp(D, 0.55 * (1 - r / 7)); col.set([t.r, t.g, t.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.rotation.x = -Math.PI / 2; scene.add(m); }

  // ---- benda: per sektor sudut supaya yang di luar pandangan dilewati
  const SECT = 12, M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), En = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), CO = new THREE.Color();
  const solids = [], blobs = [], bins = Array.from({ length: SECT }, () => ({})), sect = (x, z) => Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECT) % SECT;
  const put = (k, x, y, z, sx, sy, sz, ry, c) => { const b = bins[sect(x, z)]; (b[k] = b[k] || []).push([x, y, z, sx, sy, sz, ry, c]); };
  const GEO = { trunk: new THREE.CylinderGeometry(0.22, 0.36, 1.6, 6), cone: new THREE.ConeGeometry(1.4, 3.2, 7), puff: new THREE.IcosahedronGeometry(1, 1), rock: new THREE.DodecahedronGeometry(1, 0), cry: new THREE.OctahedronGeometry(0.7, 0), slab: new THREE.BoxGeometry(1, 1, 1), hill: new THREE.ConeGeometry(1, 1, 7) };
  { const p = GEO.puff.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.13 * Math.sin(x * 7 + z * 5) * Math.cos(y * 6); p.setXYZ(i, x * k, y * k, z * k); } GEO.puff.computeVertexNormals(); }
  const MAT = { trunk: lam('#fff'), cone: lam('#fff'), puff: lam('#fff'), rock: lam('#fff'), slab: lam('#fff'), cry: lam('#fff', { emissive: '#3a3a80', emissiveIntensity: 0.7 }), hill: new THREE.MeshLambertMaterial({ color: '#fff', flatShading: true }) };
  const free = (x, z, r) => solids.every((s) => Math.hypot(s.x - x, s.z - z) > s.r + r);
  // lingkaran batu di sekitar titik awal: penanda arah + tempat yang diingat pemain
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.35, x = Math.cos(a) * 13, z = Math.sin(a) * 13, h = rnd(2.4, 3.8); put('slab', x, h / 2 - 0.1, z, 1.1, h, 0.7, -a + rnd(-0.2, 0.2), i % 2 ? '#8f95a3' : '#a3a7b0'); if (i % 3 === 0) put('cry', x, h + 0.75, z, 0.55, 0.9, 0.55, 0, '#7fe7ff'); solids.push({ x, z, r: 0.85 }); blobs.push([x, z, 1.4]); }
  for (let i = 0, n = 0; i < 400 && n < 96; i++) {
    const a = Math.random() * 6.283, r = Math.sqrt(rnd(0.08, 1)) * (ARENA + 26), x = Math.cos(a) * r, z = Math.sin(a) * r, inside = r < ARENA, k = n % 8, y = heightAt(x, z) - (inside ? 0 : 0.35);
    if (r < 9 || !free(x, z, 2.6) || (inside && n > 40 && Math.random() < 0.75)) continue; n++;
    const sc = rnd(0.85, 1.6) * (inside ? 1 : 1.35), ry = Math.random() * 6;
    if (k < 3) { put('trunk', x, y + 0.8 * sc, z, sc, sc, sc, ry, '#7a5638'); const c = ['#3f8f4f', '#4aa35a', '#2f7a4a'][n % 3]; put('cone', x, y + 2.7 * sc, z, sc, sc, sc, ry, c); put('cone', x, y + 3.9 * sc, z, 0.76 * sc, 0.8 * sc, 0.76 * sc, ry + 0.4, c); put('cone', x, y + 5 * sc, z, 0.5 * sc, 0.62 * sc, 0.5 * sc, ry + 0.8, '#5cb163'); if (inside) solids.push({ x, z, r: 0.5 * sc }); blobs.push([x, z, 1.5 * sc]); }
    else if (k < 6) { put('trunk', x, y + 1.1 * sc, z, sc, 1.5 * sc, sc, ry, '#6e4a33'); const c = ['#7db843', '#a9c23f', '#5da84a', '#e0b53c'][n % 4]; for (let j = 0; j < 4; j++) { const q = ry + j * 2.1, d = j ? 0.95 * sc : 0, s = (j ? rnd(0.95, 1.25) : 1.55) * sc; put('puff', x + Math.cos(q) * d, y + (j ? 2.9 + j * 0.22 : 3.7) * sc, z + Math.sin(q) * d, s, s * 0.85, s, q, c); } if (inside) solids.push({ x, z, r: 0.5 * sc }); blobs.push([x, z, 1.9 * sc]); }
    else if (k === 6) { const s = rnd(0.7, 1.5); put('rock', x, y + 0.3, z, s, s * 0.75, s * 0.9, ry, '#8f93a0'); if (inside) solids.push({ x, z, r: s * 0.95 }); blobs.push([x, z, s * 1.2]); }
    else for (let j = 0; j < 3; j++) put('cry', x + Math.cos(j * 2.1) * 0.5 * (j ? 1 : 0), y + 0.6, z + Math.sin(j * 2.1) * 0.5 * (j ? 1 : 0), j ? 0.5 : 0.8, j ? 1 : 2, j ? 0.5 : 0.8, j, ['#9b7bff', '#7fe7ff', '#ff9ac0'][n % 3]);
  }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283 + rnd(-0.1, 0.1), r = 88, h = rnd(12, 30); put('hill', Math.cos(a) * r, h * 0.38, Math.sin(a) * r, rnd(13, 22), h, rnd(13, 20), i, '#7f9bb0'); }
  for (const b of bins) for (const k in b) { const m = new THREE.InstancedMesh(GEO[k], MAT[k], b[k].length); b[k].forEach(([x, y, z, sx, sy, sz, ry, c], i) => { M.compose(V.set(x, y, z), Qn.setFromEuler(En.set(0, ry, 0)), S.set(sx, sy, sz)); m.setMatrixAt(i, M); m.setColorAt(i, CO.set(c)); }); m.computeBoundingSphere(); scene.add(m); }
  { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const list = blobs.filter(([a, b]) => Math.hypot(a, b) < ARENA - 1), m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), list.length); Qn.setFromEuler(En.set(-Math.PI / 2, 0, 0)); list.forEach(([a, b, r], i) => { M.compose(V.set(a, 0.04, b), Qn, S.set(r * 2.4, r * 2.4, 1)); m.setMatrixAt(i, M); }); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); }
  const cloudM = new THREE.MeshBasicMaterial({ color: '#fff', fog: false, transparent: true, opacity: 0.9 }), clouds = new THREE.InstancedMesh(GEO.puff, cloudM, 42); clouds.frustumCulled = false; scene.add(clouds);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, r = rnd(80, 130), y = rnd(34, 58), s = rnd(5, 9); for (let j = 0; j < 3; j++) { M.compose(V.set(Math.cos(a) * r + (j - 1) * s * 0.9 * -Math.sin(a), y + (j === 1 ? s * 0.18 : 0), Math.sin(a) * r + (j - 1) * s * 0.9 * Math.cos(a)), Qn.identity(), S.set(s * (j === 1 ? 1 : 0.7), s * (j === 1 ? 0.42 : 0.28), s * (j === 1 ? 1 : 0.7))); clouds.setMatrixAt(i * 3 + j, M); } }

  // ---- rumput bergoyang + bunga
  const uT = { value: 0 }, N = lite ? 2600 : mid ? 6000 : 13000;
  { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0.05, 0, 0, 0, 1, 0], 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); // normal ke atas: rumput menyatu dengan warna tanah
    const sway = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uT = uT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float ph=uT*1.7+instanceMatrix[3].x*.5+instanceMatrix[3].z*.4, q=position.y*position.y; transformed.x+=sin(ph)*.18*q; transformed.z+=cos(ph*.8)*.12*q; }'); }; return m; };
    const per = 26, CL = Math.floor(N / per), grass = new THREE.InstancedMesh(bg, sway(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })), CL * per), FN = lite ? 160 : 520, fl = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshLambertMaterial({ emissive: '#fff', emissiveIntensity: 0.12 }), FN);
    const greens = ['#5fae48', '#77bd4c', '#93cc58', '#69b04f'], fc = ['#4c6ef5', '#ffffff', '#ffd43b', '#ff7eb0', '#ff6b57']; let gi = 0, fi = 0;
    for (let c = 0; c < CL; c++) { const a = Math.random() * 6.283, r = 3 + Math.sqrt(Math.random()) * (ARENA - 3), cx = Math.cos(a) * r, cz = Math.sin(a) * r, sp = rnd(0.7, 2.4), tn = greens[c % 4], col = fc[Math.floor((Math.sin(cx * 0.2) + Math.cos(cz * 0.17) + 2) * 1.24) % 5];
      for (let i = 0; i < per; i++) { const q = Math.random() * 6.283, d = Math.sqrt(Math.random()) * sp; M.compose(V.set(cx + Math.cos(q) * d, 0, cz + Math.sin(q) * d), Qn.setFromEuler(En.set(rnd(-0.15, 0.15), Math.random() * 6.283, rnd(-0.18, 0.18))), S.set(1, rnd(0.22, 0.6), 1)); grass.setMatrixAt(gi, M); grass.setColorAt(gi++, CO.set(tn).offsetHSL(0, 0, rnd(-0.05, 0.05))); }
      if (c % 4 === 0) for (let i = 0; i < 7 && fi < FN; i++) { const q = Math.random() * 6.283, d = Math.random() * sp; M.compose(V.set(cx + Math.cos(q) * d, rnd(0.25, 0.5), cz + Math.sin(q) * d), Qn.identity(), S.setScalar(rnd(0.8, 1.4))); fl.setMatrixAt(fi, M); fl.setColorAt(fi++, CO.set(col)); } }
    fl.count = fi; grass.frustumCulled = fl.frustumCulled = false; scene.add(grass, fl); }
  // ---- kunang-kunang
  const FN = lite ? 22 : 60, fp = new Float32Array(FN * 3), seed = Array.from({ length: FN }, () => [rnd(-30, 30), rnd(0.5, 3), rnd(-30, 30), Math.random() * 6.283]), fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { o: { value: 0.5 } }, vertexShader: 'void main(){ vec4 m=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(26.0,90.0/-m.z); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float o; void main(){ float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0) discard; gl_FragColor=vec4(1.0,0.86,0.5,pow(1.0-r,2.0)*o); }' });
  const flies = new THREE.Points(fg, fm); flies.frustumCulled = false; scene.add(flies);

  // ---- waktu hari: berpindah halus
  const T = (k) => { const s = TIMES[k]; return { c: [...s.sky, s.fog, s.sun[0], s.hemi[0], s.hemi[1]].map((x) => new THREE.Color(x)), p: new THREE.Vector3(...s.sun[2]), n: [s.sun[1], s.hemi[2], s.fire, k === 'malam' ? 0.9 : 0] }; };
  let cur = T('pagi'), want = cur; const apply = () => { const [a, b, c, f, s, h, g] = cur.c; su.a.value.copy(a); su.b.value.copy(b); su.c.value.copy(c); scene.fog.color.copy(f); sun.color.copy(s); su.sunC.value.copy(s); hemi.color.copy(h); hemi.groundColor.copy(g); sun.position.copy(cur.p); su.sunD.value.copy(cur.p).normalize(); sun.intensity = cur.n[0]; hemi.intensity = cur.n[1]; fm.uniforms.o.value = cur.n[2]; su.star.value = cur.n[3]; cloudM.color.copy(f).lerp(CO.set('#fff'), 0.45); }; apply();
  return {
    solids, setTime(k, now = false) { want = T(k); if (now) { cur = T(k); apply(); } },
    /** Dorong keluar dari batang/batu; dipakai pemain & golem. */
    resolve(p, r) { for (const s of solids) { const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), m = s.r + r; if (d < m) { if (d < 1e-3) { p.x += m; continue; } const nx = dx / d, nz = dz / d, k = m - d; p.x += nx * k - nz * k * 0.35; p.z += nz * k + nx * k * 0.35; } } },
    update(dt, t, cam) { uT.value = t; sky.position.copy(cam.position); clouds.rotation.y = t * 0.004; const k = 1 - Math.exp(-dt / 2.2); cur.c.forEach((c, i) => c.lerp(want.c[i], k)); cur.p.lerp(want.p, k); cur.n = cur.n.map((v, i) => v + (want.n[i] - v) * k); apply();
      for (let i = 0; i < FN; i++) { const s = seed[i]; fp[i * 3] = s[0] + Math.sin(t * 0.5 + s[3]) * 1.4; fp[i * 3 + 1] = s[1] + Math.sin(t * 0.9 + s[3] * 2) * 0.4; fp[i * 3 + 2] = s[2] + Math.cos(t * 0.4 + s[3]) * 1.4; } fg.attributes.position.needsUpdate = true; },
  };
}
