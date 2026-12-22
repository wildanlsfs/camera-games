// golem.js - model golem batu low poly BERKERANGKA (hirarki pivot = tulang) + penerap pose dari golem-anim.js.
// Acuan bentuk (dilihat, tidak disalin): bahu & kepalan besar, kepala kecil terbenam di antara bahu, badan bulat, lengan panjang,
// kaki pendek tebal, kristal menyala di punggung/dada. Tanpa wajah: cahaya hanya dari kristal inti di dada.
import * as THREE from 'three';

const ico = new THREE.IcosahedronGeometry(1, 0), box = new THREE.BoxGeometry(1, 1, 1), oct = new THREE.OctahedronGeometry(1, 0), cone = new THREE.ConeGeometry(1, 1, 5);

// Palet per jenis: siluet sama, warna & cahaya inti berbeda supaya ancaman terbaca dari jauh.
const PAL = {
  golem: ['#aab0c0', '#7d8398', '#929aaa', '#ff7a3a'], runner: ['#d3b083', '#96734e', '#b8935f', '#ffd23a'], thrower: ['#8fae84', '#5a7a58', '#74966b', '#b6ff4a'],
  big: ['#9a80b8', '#74589a', '#8468a8', '#ff4d8a'], boss: ['#5d5a78', '#38354f', '#4a4766', '#ff3b2f'],
};
export function buildGolem({ big = false, kind = big ? 'big' : 'golem' } = {}) {
  const [stone, dark, midCol, glowCol] = PAL[kind]; big = kind === 'big' || kind === 'boss';
  const mats = [];
  const lam = (c) => { const m = new THREE.MeshLambertMaterial({ color: c, flatShading: true, emissive: '#000000' }); mats.push(m); return m; };
  const mStone = lam(stone), mDark = lam(dark), mMid = lam(midCol);
  const coreMat = new THREE.MeshBasicMaterial({ color: glowCol }), crystalMat = new THREE.MeshBasicMaterial({ color: glowCol });
  const part = (geo, mat, parent, x, y, z, sx, sy, sz, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry; parent.add(m); return m; };
  const pivot = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const root = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 10), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03; root.add(shadow);
  const body = pivot(root, 0, 0, 0);                 // jatuh / tenggelam / rebah
  const hipY = 1.0, hips = pivot(body, 0, hipY, 0);  // pelvis
  part(ico, mDark, hips, 0, 0.05, 0, 0.62, 0.38, 0.5);

  // kaki: pinggul → paha → lutut → betis + telapak
  const leg = (sx) => {
    const hip = pivot(hips, sx * 0.34, -0.05, 0);
    part(ico, mStone, hip, 0, -0.3, 0, 0.3, 0.42, 0.32);
    const knee = pivot(hip, 0, -0.58, 0);
    part(ico, mMid, knee, 0, -0.26, 0.02, 0.26, 0.36, 0.28);
    part(box, mDark, knee, 0, -0.5, 0.14, 0.4, 0.16, 0.56);
    return { hip, knee };
  };
  const LL = leg(1), LR = leg(-1);

  // badan atas: pivot pinggang → perut bulat, dada, bahu, kepala, lengan
  const waist = pivot(hips, 0, 0.18, 0);
  part(ico, mStone, waist, 0, 0.42, 0, 0.62, 0.55, 0.5);                 // perut/dada bulat
  part(ico, mMid, waist, 0, 0.92, 0, 0.72, 0.4, 0.52);                    // dada atas lebar
  const core = part(oct, coreMat, waist, 0, 0.72, 0.43, 0.15, 0.2, 0.1);   // kristal inti di dada (satu-satunya cahaya "wajah")
  // cahaya inti = sprite aditif (bukan PointLight): lampu dinamis menambah biaya shading ke SEMUA objek, sprite hampir gratis
  const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: glowCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  lamp.position.set(0, 0.74, 0.5); lamp.scale.setScalar(0.1); waist.add(lamp);
  for (const [x, z, s] of [[0, -0.42, 1], [-0.32, -0.38, 0.7], [0.3, -0.36, 0.75]]) { const c = part(cone, crystalMat, waist, x, 1.12, z, 0.14 * s, 0.5 * s, 0.14 * s); c.rotation.x = -0.35; }
  const neck = pivot(waist, 0, 1.12, 0.04);
  part(ico, mDark, neck, 0, 0.14, 0.04, 0.27, 0.25, 0.27);                // kepala kecil, polos tanpa wajah

  const arm = (sx) => {
    const sh = pivot(waist, sx * 0.86, 0.98, 0);
    part(ico, mStone, sh, sx * 0.1, 0.05, 0, 0.4, 0.36, 0.4);              // bahu besar
    part(ico, mMid, sh, 0, -0.38, 0, 0.24, 0.46, 0.26);                    // lengan atas
    const el = pivot(sh, 0, -0.82, 0);
    part(ico, mDark, el, 0, -0.34, 0, 0.26, 0.44, 0.28);                   // lengan bawah
    part(ico, mStone, el, 0, -0.86, 0.02, 0.38, 0.34, 0.38);               // kepalan besar
    return { sh, el };
  };
  const AL = arm(1), AR = arm(-1);

  const flashables = mats;
  return {
    root, body, hips, waist, neck, core, lamp,
    arms: { L: AL, R: AR }, legs: { L: LL, R: LR }, mats: flashables, crystalMat, coreMat, shadow,
    /** Terapkan pose (lihat FIELDS di golem-anim.js). */
    apply(p) {
      body.position.y = p.drop - p.sink; body.rotation.x = p.fall;
      waist.rotation.set(p.lean, p.twist, p.sway); neck.rotation.x = p.head;
      AL.sh.rotation.set(p.alx, 0, p.alz); AR.sh.rotation.set(p.arx, 0, -p.arz); AL.el.rotation.x = p.ale; AR.el.rotation.x = p.are;
      LL.hip.rotation.x = p.llh; LL.knee.rotation.x = p.llk; LR.hip.rotation.x = p.lrh; LR.knee.rotation.x = p.lrk;
    },
    /** Kilatan/tint: flash 0..1 putih-oranye saat kena, ice 0..1 biru saat melambat, glow 0..1 cahaya inti saat menyerang. */
    tint({ flash = 0, ice = 0, glow = 0 }) {
      const r = Math.min(1, flash * 0.9 + ice * 0.1), g = Math.min(1, flash * 0.7 + ice * 0.3), b = Math.min(1, flash * 0.4 + ice * 0.55);
      for (const m of mats) m.emissive.setRGB(r * 0.8, g * 0.8, b * 0.8);
      core.scale.setScalar(0.15 + glow * 0.12); core.material = coreMat; lamp.material.opacity = glow * 0.38; lamp.scale.setScalar(0.18 + glow * 0.42);
      coreMat.color.set(glow > 0.6 ? '#ffe9a0' : glowCol);
    },
  };
}
