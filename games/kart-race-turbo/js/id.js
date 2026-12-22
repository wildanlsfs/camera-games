// Teks tampilan bahasa Indonesia untuk label yang berasal dari logika (motion.js, framing.js, tracks.js).
// Logika dan tesnya tetap memakai label aslinya; hanya yang tampil di layar yang diterjemahkan.
const EXACT = {
  Balanced: 'Seimbang', 'Top Speed': 'Kecepatan', Handling: 'Kendali', Acceleration: 'Akselerasi',
  Beginner: 'Pemula', Technical: 'Teknis', Speed: 'Cepat',
  'Wide, flowing road: easy to learn, hard to lose': 'Jalan lebar mengalir, cocok untuk mulai',
  'Hairpins and 4 jump ramps on a narrow road': 'Tikungan tajam dan 4 tanjakan lompat di jalan sempit',
  'Long straights, chicanes and 8 boost pads': 'Lurusan panjang, belokan zigzag, dan 8 landasan turbo',
  'step into your side of the picture': 'masuk ke sisimu di gambar', 'step in front of the camera': 'berdiri di depan kamera',
  'too dark, face a lamp or window': 'terlalu gelap, menghadaplah ke lampu atau jendela',
  'a bit dim, add light from the front for smoother steering': 'agak redup, tambah cahaya dari depan supaya kemudi lebih halus',
  'move closer to the camera': 'maju mendekati kamera', 'move back a little so your hands fit': 'mundur sedikit supaya tanganmu muat',
  'move to the right on the preview': 'geser ke kanan di gambar', 'move to the left on the preview': 'geser ke kiri di gambar',
  'tilt the camera up or sit lower': 'dongakkan kamera atau duduk lebih rendah', 'tilt the camera down or sit higher': 'tundukkan kamera atau duduk lebih tinggi',
  'hold both hands up in front of you, as if gripping a wheel': 'angkat kedua tangan di depanmu seperti memegang setir',
};
const WORDS = { READY: 'SIAP', HOLD: 'TAHAN', 'NO PLAYER': 'TIDAK TERLIHAT', DRIVE: 'JALAN', FIRE: 'TEMBAK', REVERSE: 'MUNDUR', BRAKE: 'REM', LEFT: 'KIRI', RIGHT: 'KANAN', PUNCH: 'PUKUL', 'AUTO-GAS': 'GAS OTOMATIS' };
export function tr(s) {
  if (typeof s !== 'string') return s;
  const m = /^Player (\d): (.*)$/.exec(s);
  if (m) return `Pemain ${m[1]}: ${tr(m[2])}`;
  if (EXACT[s]) return EXACT[s];
  for (const k of Object.keys(WORDS)) if (s.startsWith(k)) return WORDS[k] + s.slice(k.length);
  return s;
}
