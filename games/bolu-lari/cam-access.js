// cam-access.js — izin & siklus hidup kamera untuk HP (salin ke tiap game; tanpa dependensi).
// Murni + sedikit pembungkus: pemetaan error getUserMedia -> pesan Indonesia, deteksi browser dalam aplikasi,
// tangga constraint (resolusi rendah -> video:true), dan sesi kamera yang berhenti saat tab disembunyikan.

const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|MicroMessenger|WhatsApp|Messenger|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|LinkedInApp|Pinterest|KAKAOTALK|; wv\)/i;

/** true bila UA berasal dari browser dalam aplikasi (Instagram/Facebook/WhatsApp/Line/TikTok/WebView) yang sering memblokir kamera. */
export function detectInApp(ua) { return IN_APP.test(String(ua || '')); }
export function detectPlatform(ua) {
  ua = String(ua || '');
  return /iPhone|iPad|iPod/i.test(ua) ? 'ios' : /Android/i.test(ua) ? 'android' : 'other';
}

const RESET_STEPS = {
  ios: ['Buka Pengaturan iPhone > Safari > Kamera > pilih "Tanya" atau "Izinkan".', 'Atau di Safari ketuk "aA" di bilah alamat > Pengaturan Situs Web > Kamera > Izinkan.', 'Kembali ke game, lalu ketuk "Coba lagi".'],
  android: ['Ketuk ikon gembok / pengaturan situs di bilah alamat > Izin > Kamera > Izinkan.', 'Atau Pengaturan HP > Aplikasi > Chrome > Izin > Kamera.', 'Kembali ke game, lalu ketuk "Coba lagi".'],
  other: ['Klik ikon gembok / kamera di bilah alamat, ubah Kamera menjadi Izinkan.', 'Muat ulang halaman jika diminta, lalu ketuk "Coba lagi".'],
};
const INAPP_STEPS = ['Ketuk menu ⋮ (atau ikon Bagikan) di pojok aplikasi ini.', 'Pilih "Buka di browser" / "Buka di Chrome" / "Buka di Safari".', 'Izinkan kamera di sana.'];

/**
 * Pemetaan error getUserMedia (atau env) -> pesan. err: {name} | null. env: {secure, hasMediaDevices, ua}.
 * Mengembalikan {kind, title, msg, steps[], canRetry}.
 */
export function camErrorInfo(err, env = {}) {
  const ua = env.ua || '', inApp = detectInApp(ua), plat = detectPlatform(ua);
  const name = (err && err.name) || '';
  const secure = env.secure !== false, hasMD = env.hasMediaDevices !== false;
  if (!secure) return { kind: 'insecure', title: 'Alamat belum aman', msg: 'Kamera hanya bisa dipakai dari alamat https:// (atau localhost). Buka game lewat alamat https.', steps: [], canRetry: false };
  if (!hasMD || name === 'InsecureError') {
    if (inApp) return { kind: 'inapp', title: 'Buka di browser dulu', msg: 'Browser di dalam aplikasi (Instagram, Facebook, WhatsApp, Line, dll.) sering memblokir kamera. Buka game ini di Chrome atau Safari.', steps: INAPP_STEPS, canRetry: false };
    return { kind: 'unsupported', title: 'Browser belum mendukung kamera', msg: 'Browser ini tidak bisa mengakses kamera. Coba Chrome (Android) atau Safari (iPhone).', steps: [], canRetry: false };
  }
  switch (name) {
    case 'NotAllowedError': case 'PermissionDeniedError':
      if (inApp) return { kind: 'inapp', title: 'Kamera diblokir', msg: 'Browser di dalam aplikasi ini memblokir kamera. Buka game ini di Chrome atau Safari.', steps: INAPP_STEPS, canRetry: true };
      return { kind: 'denied', title: 'Izin kamera ditolak', msg: 'Game tidak bisa melihat gerakanmu karena izin kamera ditolak. Kamu bisa membukanya lagi:', steps: RESET_STEPS[plat], canRetry: true };
    case 'SecurityError':
      return inApp ? { kind: 'inapp', title: 'Kamera diblokir', msg: 'Browser di dalam aplikasi ini memblokir kamera. Buka game ini di Chrome atau Safari.', steps: INAPP_STEPS, canRetry: true }
        : { kind: 'security', title: 'Kamera diblokir', msg: 'Browser memblokir kamera untuk halaman ini (kebijakan keamanan atau pengaturan situs).', steps: RESET_STEPS[plat], canRetry: true };
    case 'NotFoundError': case 'DevicesNotFoundError':
      return { kind: 'notfound', title: 'Kamera tidak ditemukan', msg: 'Perangkat ini tidak punya kamera yang bisa dipakai. Kamu tetap bisa main tanpa kamera.', steps: [], canRetry: true };
    case 'NotReadableError': case 'TrackStartError': case 'AbortError':
      return { kind: 'busy', title: 'Kamera tidak bisa dibuka', msg: 'Kamera dipakai aplikasi lain, atau aplikasi browsernya belum diberi izin kamera oleh sistem.', steps: ['Tutup aplikasi lain yang memakai kamera.', 'Di TV: buka Pengaturan > Aplikasi > (browser yang dipakai) > Izin > Kamera > Izinkan. Izin di halaman web saja belum cukup.', 'Cabut webcam, colok lagi, lalu buka ulang browser.'], canRetry: true };
    case 'OverconstrainedError': case 'ConstraintNotSatisfiedError':
      return { kind: 'constraint', title: 'Kamera tidak cocok', msg: 'Pengaturan kamera tidak didukung perangkat ini. Coba lagi, atau main tanpa kamera.', steps: [], canRetry: true };
    case 'CameraTimeout':
      return { kind: 'timeout', title: 'Kamera menyala, tapi gambarnya tidak masuk', msg: 'Lampu kamera hidup, tetapi browser tidak menerima video darinya. Biasanya karena browser TV atau tipe webcamnya.', steps: ['Cabut webcam, colok lagi, lalu ketuk "Coba lagi".', 'Tutup aplikasi browser sepenuhnya, buka lagi.', 'Coba browser lain (Chrome atau Puffin TV) bila ada.'], canRetry: true };
    case 'PoseLoadError':
      return { kind: 'model', title: 'Pembaca gerakan belum termuat', msg: 'Sambungkan ke internet sekali, lalu coba lagi.', steps: [], canRetry: true };
    default:
      return { kind: 'unknown', title: 'Kamera belum bisa dipakai', msg: inApp ? 'Browser dalam aplikasi sering memblokir kamera. Coba buka di Chrome atau Safari.' : 'Ada masalah saat menyalakan kamera. Coba lagi ya.', steps: inApp ? INAPP_STEPS : [], canRetry: true };
  }
}

/** Urutan constraint: yang diminta game -> 640x480 depan -> video:true. Tanpa duplikat berurutan. */
export function constraintLadder(first) {
  const low = { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
  const out = [];
  if (first) out.push(first);
  if (!first || JSON.stringify(first) !== JSON.stringify(low)) out.push(low);
  out.push(true);
  return out;
}
/** HP/tablet layar sentuh memakai 640x480 langsung (cukup untuk model pose, hemat baterai); desktop pakai constraint game. */
export function pickFirstVideo(gameVideo, ua) { return detectPlatform(ua) !== 'other' ? constraintLadder(null)[0] : gameVideo; }

/** getUserMedia dengan batas waktu: browser TV kadang tidak pernah menjawab walau izin sudah diberikan. Stream yang datang terlambat dilepas. */
export function gumTimed(md, constraints, ms) {
  let timer = 0, late = false;
  const pending = md.getUserMedia(constraints);
  pending.then((s) => { if (late) s.getTracks().forEach((t) => t.stop()); }, () => {});
  return Promise.race([pending, new Promise((_, rej) => { timer = setTimeout(() => { late = true; rej(Object.assign(new Error('getUserMedia tidak menjawab'), { name: 'CameraTimeout' })); }, ms); })]).finally(() => clearTimeout(timer));
}
/** Webcam USB di TV sering hanya terbuka bila diminta lewat deviceId-nya. */
export async function deviceConstraints(md) {
  try { return (await md.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => ({ deviceId: { exact: d.deviceId } })); } catch (_) { return []; }
}
/** Sudah diizinkan = tidak ada pertanyaan yang harus dijawab pemain, jadi cukup tunggu sebentar. */
export async function gumWait(nav) {
  try { if ((await nav.permissions.query({ name: 'camera' })).state === 'granted') return 12000; } catch (_) {}
  return 60000;
}

/** Buka stream; error selain Overconstrained langsung dilempar (izin ditolak tidak diulang). */
export async function openCameraStream(md, firstVideo, { wait = 60000, skip = 0 } = {}) {
  const ladder = constraintLadder(firstVideo), list = ladder.slice(skip % ladder.length);
  let lastErr, devs = false;
  for (let i = 0; ; i++) {
    if (i >= list.length) { if (devs) break; devs = true; list.push(...await deviceConstraints(md)); if (i >= list.length) break; }
    try { return await gumTimed(md, { video: list[i], audio: false }, wait); }
    catch (e) {
      lastErr = e;
      if (e && /NotReadable|TrackStart|Abort/.test(e.name || '')) await new Promise((r) => setTimeout(r, 600));
      else if (!e || (e.name !== 'OverconstrainedError' && e.name !== 'ConstraintNotSatisfiedError' && e.name !== 'TypeError' && e.name !== 'CameraTimeout')) throw e;
    }
  }
  throw lastErr;
}

/**
 * Sesi kamera: start() hanya dipanggil dari gestur; menghentikan stream lama dulu; berhenti saat tab
 * disembunyikan lalu pulih saat kembali. onLost(err) dipanggil bila gagal pulih.
 */
export function createCamSession({ video, firstVideo, onStream, onLost, win = globalThis.window, doc = globalThis.document, nav = globalThis.navigator }) {
  let stream = null, want = false, starting = null, skip = 0;
  const stopTracks = () => { if (stream) { stream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); } stream = null; if (video) video.srcObject = null; };
  async function start() {
    if (starting) return starting;
    starting = (async () => {
      try { return await attempt(); } catch (e) { if (!e || !e.noFrames || !want) throw e; return attempt(); } // terbuka tanpa gambar: coba pengaturan lain sekali
    })();
    try { return await starting; } finally { starting = null; }
  }
  async function attempt() {
      stopTracks(); want = true;
      if (!(win ? win.isSecureContext !== false : true) || !nav || !nav.mediaDevices || !nav.mediaDevices.getUserMedia) throw Object.assign(new Error('tidak ada getUserMedia'), { name: 'InsecureError' });
      const st = await openCameraStream(nav.mediaDevices, firstVideo, { wait: await gumWait(nav), skip });
      if (!want) { st.getTracks().forEach((t) => t.stop()); return null; }
      stream = st;
      video.muted = true; video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.autoplay = true;
      video.srcObject = st;
      // Browser TV kadang tak pernah menyelesaikan play() walau kamera sudah terbuka: beri batas waktu.
      let timer = 0;
      try {
        const res = await Promise.race([video.play().then(() => 'ok'), new Promise((r) => { timer = setTimeout(() => r('timeout'), 7000); })]);
        if (res === 'timeout' && !(video.videoWidth > 0)) { skip++; throw Object.assign(new Error('play timeout'), { name: 'CameraTimeout', noFrames: true }); }
      } catch (e) { stopTracks(); throw Object.assign(e, { name: e.name === 'NotAllowedError' ? 'AbortError' : e.name }); } finally { clearTimeout(timer); }
      st.getVideoTracks().forEach((t) => { t.onended = () => { if (want && doc.visibilityState !== 'hidden') recover(); }; });
      if (onStream) onStream(st);
      return st;
  }
  async function recover() {
    if (!want || stream || starting) return;
    try { await start(); } catch (e) { if (onLost) onLost(e); }
  }
  function stop() { want = false; stopTracks(); }
  if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', () => {
    if (!want) return;
    if (doc.hidden) stopTracks();      // lampu kamera padam saat tab tidak terlihat
    else recover();
  });
  return { start, stop, get active() { return !!stream; }, get wanted() { return want; } };
}
