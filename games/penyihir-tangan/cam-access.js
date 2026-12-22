// cam-access.js: izin kamera yang ramah HP (salin ke tiap game, tanpa dependensi).
// - classifyCamError(): pemetaan murni error getUserMedia -> pesan Indonesia (diuji di test/cam-access.test.js)
// - CameraSession: getUserMedia berlapis, hentikan stream lama, lepas saat tab disembunyikan, pulihkan saat kembali
// - askCamera(): layar pra-izin (dipanggil dari tap tombol) + layar error dengan "Coba lagi" yang benar-benar memanggil ulang
// Video TIDAK dikirim ke mana pun: frame hanya dibaca di perangkat untuk mendeteksi pose.

export function detectEnv(nav = globalThis.navigator, loc = globalThis.location) {
  const ua = (nav && nav.userAgent) || '';
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|WhatsApp|Snapchat|TikTok|musical_ly|Twitter|GSA\/|; wv\)/i.test(ua) || (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua) && /AppleWebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua));
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
  const android = /Android/i.test(ua);
  const host = (loc && loc.hostname) || '';
  const secure = (typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : (loc && loc.protocol === 'https:')) || host === 'localhost' || host === '127.0.0.1';
  return { ua, inApp, ios, android, mobile: ios || android, secure, hasMedia: !!(nav && nav.mediaDevices && nav.mediaDevices.getUserMedia) };
}

const OPEN_STEPS = {
  ios: ['Buka Pengaturan iPhone > Safari > Kamera, pilih Izinkan (atau Tanya).', 'Atau ketuk ikon "aA" di bilah alamat > Pengaturan Situs Web > Kamera > Izinkan.', 'Muat ulang halaman, lalu ketuk Coba lagi.'],
  android: ['Ketuk ikon gembok (atau tombol pengaturan) di sebelah alamat situs.', 'Pilih Izin > Kamera > Izinkan.', 'Ketuk Coba lagi (muat ulang halaman bila perlu).'],
  other: ['Klik ikon gembok di bilah alamat > Pengaturan situs > Kamera > Izinkan.', 'Ketuk Coba lagi (muat ulang halaman bila perlu).'],
};
const openSteps = (env) => (env.ios ? OPEN_STEPS.ios : env.android ? OPEN_STEPS.android : OPEN_STEPS.other);

/** Pemetaan murni error -> { kind, title, text, steps[] }. env dari detectEnv(). */
export function classifyCamError(err, env = {}) {
  const name = (err && (err.name || err.code)) || '';
  const e = { ios: false, android: false, inApp: false, secure: true, hasMedia: true, ...env };
  const IN_APP = { kind: 'inapp', title: 'Buka di Chrome atau Safari', text: 'Browser di dalam aplikasi (Instagram, Facebook, WhatsApp, Line, dll.) sering memblokir kamera.', steps: ['Ketuk menu titik tiga atau ikon bagikan di pojok layar.', e.ios ? 'Pilih "Buka di Safari".' : 'Pilih "Buka di Chrome" (atau "Buka di browser").', 'Lalu ketuk Izinkan Kamera lagi.'] };
  if (name === 'CameraTimeout') return { kind: 'timeout', title: 'Kamera menyala, tapi gambarnya tidak masuk', text: 'Lampu kamera hidup, tetapi browser tidak menerima video darinya. Biasanya karena browser TV atau tipe webcamnya.', steps: ['Cabut webcam, colok lagi, lalu ketuk Coba lagi.', 'Tutup aplikasi browser sepenuhnya, buka lagi.', 'Coba browser lain (Chrome atau Puffin TV) bila ada.'] };
  if (name === 'ModelLoadError') return { kind: 'model', title: 'Model gerakan gagal dimuat', text: 'Kamera sudah siap, tetapi model pembaca gerakan perlu internet sebentar untuk diunduh.', steps: ['Periksa koneksi internet kamu.', 'Ketuk Coba lagi.'] };
  if (!e.hasMedia || name === 'TypeError') {
    if (e.inApp) return IN_APP;
    if (!e.secure) return { kind: 'insecure', title: 'Kamera butuh sambungan aman', text: 'Browser hanya mengizinkan kamera di alamat https:// (atau localhost).', steps: ['Buka game lewat alamat yang diawali https://.'] };
    return { kind: 'unsupported', title: 'Browser ini belum mendukung kamera', text: 'Coba buka di Chrome atau Safari versi terbaru.', steps: [] };
  }
  switch (name) {
    case 'NotAllowedError': case 'PermissionDeniedError':
      if (e.inApp) return IN_APP;
      return { kind: 'denied', title: 'Izin kamera ditolak', text: 'Game butuh kamera untuk membaca gerakan badanmu. Izinkan kamera dulu, atau main tanpa kamera.', steps: openSteps(e) };
    case 'NotFoundError': case 'DevicesNotFoundError':
      return { kind: 'nodevice', title: 'Kamera tidak ditemukan', text: 'Perangkat ini tidak punya kamera depan yang bisa dipakai.', steps: ['Pastikan kamera tidak dilepas atau dinonaktifkan.', 'Atau main tanpa kamera.'] };
    case 'NotReadableError': case 'TrackStartError': case 'AbortError':
      return { kind: 'busy', title: 'Kamera tidak bisa dibuka', text: 'Kamera dipakai aplikasi lain, atau aplikasi browsernya belum diberi izin kamera oleh sistem.', steps: ['Tutup aplikasi lain yang memakai kamera (video call, kamera, dll.).', 'Di TV: buka Pengaturan > Aplikasi > (browser yang dipakai) > Izin > Kamera > Izinkan. Izin di halaman web saja belum cukup.', 'Cabut webcam, colok lagi, lalu buka ulang browser.'] };
    case 'OverconstrainedError': case 'ConstraintNotSatisfiedError':
      return { kind: 'overconstrained', title: 'Kamera tidak cocok', text: 'Pengaturan kamera yang diminta tidak didukung perangkat ini.', steps: ['Ketuk Coba lagi.'] };
    case 'SecurityError':
      return { kind: 'insecure', title: 'Kamera diblokir kebijakan keamanan', text: e.secure ? 'Kamera diblokir oleh pengaturan browser atau halaman penyemat.' : 'Browser hanya mengizinkan kamera di alamat https:// (atau localhost).', steps: e.secure ? openSteps(e) : ['Buka game lewat alamat yang diawali https://.'] };
    default:
      return { kind: 'unknown', title: 'Kamera belum bisa dibuka', text: 'Terjadi kendala saat membuka kamera' + (name ? ` (${name})` : '') + '.', steps: ['Ketuk Coba lagi, atau main tanpa kamera.'] };
  }
}

/** Daftar constraint berlapis. Mobile: 640x480 ringan; desktop: 720p (webcam murah tahan 30 fps di 720p). */
export function constraintLadder(env = {}) {
  const size = env.mobile ? { width: { ideal: 640 }, height: { ideal: 480 } } : { width: { ideal: 1280 }, height: { ideal: 720 } };
  return [
    { video: { facingMode: 'user', ...size, frameRate: { ideal: 30 } }, audio: false },
    { video: true, audio: false },
  ];
}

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

const stopStream = (s) => { if (s) for (const t of s.getTracks()) { try { t.stop(); } catch (_) {} } };

export class CameraSession {
  constructor(video, { nav = globalThis.navigator, onLost = null, playTimeoutMs = 7000 } = {}) {
    this.playTimeoutMs = playTimeoutMs; this.stage = 'idle';
    this.video = video; this.nav = nav; this.stream = null; this.state = 'idle'; this.wantLive = false; this.onLost = onLost; this.env = detectEnv(nav);
    this._opening = null; this._life = false; this._skip = 0;
  }
  get live() { return this.state === 'live'; }
  /** Harus dipanggil dari gestur pengguna saat pertama kali. Selalu menghentikan stream lama dulu. */
  open() {
    if (this._opening) return this._opening;
    this._opening = this._open().finally(() => { this._opening = null; });
    return this._opening;
  }
  async _open() {
    this.stop(true); this.state = 'opening'; this.stage = 'menunggu izin / membuka kamera';
    const md = this.nav && this.nav.mediaDevices;
    if (!md || !md.getUserMedia) { this.state = 'error'; throw Object.assign(new Error('no mediaDevices'), { name: 'TypeError' }); }
    let stream = null, lastErr = null;
    const wait = await gumWait(this.nav), ladder = constraintLadder(this.env).map((c) => c.video);
    // Percobaan sebelumnya terbuka tapi tanpa gambar: mulai dari pengaturan berikutnya, bukan mengulang yang sama.
    const list = ladder.slice(this._skip % ladder.length); let i = 0, devs = false, used = null;
    for (;;) {
      if (i >= list.length) { if (devs || !/NotReadable|TrackStart|Abort|Overconstrained|ConstraintNotSatisfied|CameraTimeout/.test((lastErr && lastErr.name) || '')) break; devs = true; list.push(...await deviceConstraints(md)); if (i >= list.length) break; }
      const c = { video: list[i++], audio: false };
      try { stream = await gumTimed(md, c, wait); used = i; break; }
      catch (e) { lastErr = e; if (!(e && /Overconstrained|ConstraintNotSatisfied|NotReadable|TrackStart|Abort|CameraTimeout/.test(e.name || '')) && e && e.name !== 'TypeError') break; if (e && /NotReadable|TrackStart|Abort/.test(e.name || '')) await new Promise((r) => setTimeout(r, 600)); }
    }
    if (!stream) { this.state = 'error'; throw lastErr; }
    const v = this.video; v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', ''); v.muted = true; v.autoplay = true; v.playsInline = true;
    v.srcObject = stream; this.stream = stream;
    this.stage = 'kamera terbuka, memutar gambar';
    // Beberapa browser TV tidak pernah menyelesaikan play() padahal kamera sudah terbuka: beri batas waktu.
    let timer = 0;
    try {
      const res = await Promise.race([v.play().then(() => 'ok'), new Promise((r) => { timer = setTimeout(() => r('timeout'), this.playTimeoutMs); })]);
      if (res === 'timeout' && !(v.videoWidth > 0)) { this._skip += used || 1; throw Object.assign(new Error('play timeout'), { name: 'CameraTimeout', noFrames: true }); }
    } catch (e) { if (!e || e.name !== 'AbortError') { stopStream(stream); this.stream = null; this.state = 'error'; throw e; } } finally { clearTimeout(timer); }
    this.stage = 'gambar masuk';
    const tr = stream.getVideoTracks()[0];
    if (tr) tr.addEventListener('ended', () => { if (this.stream === stream && this.state === 'live') { this.state = 'paused'; this.stream = null; if (this.onLost) this.onLost('ended'); } });
    this.state = 'live'; this.wantLive = true;
    return stream;
  }
  stop(keepWant = false) {
    stopStream(this.stream); this.stream = null;
    if (this.video) { try { this.video.srcObject = null; } catch (_) {} }
    if (this.state !== 'idle') this.state = 'paused';
    if (!keepWant) this.wantLive = false;
  }
  /** Hentikan kamera saat tab disembunyikan, pulihkan saat kembali. Rotasi layar tidak menyentuh stream. */
  bindLifecycle(doc = globalThis.document) {
    if (this._life) return; this._life = true;
    const on = async () => {
      if (doc.hidden) { if (this.live) { const w = this.wantLive; this.stop(true); this.wantLive = w; } return; }
      if (this.wantLive && !this.live && !this._opening) {
        try { await this.open(); } catch (e) { this.state = 'paused'; if (this.onLost) this.onLost(e); }
      }
    };
    doc.addEventListener('visibilitychange', on); globalThis.addEventListener('pagehide', () => { if (this.live) { const w = this.wantLive; this.stop(true); this.wantLive = w; } });
    globalThis.addEventListener('pageshow', (e) => { if (e.persisted) on(); });
  }
}

export async function permissionState(nav = globalThis.navigator) {
  try { if (nav.permissions && nav.permissions.query) return (await nav.permissions.query({ name: 'camera' })).state; } catch (_) {}
  return 'unknown';
}

const CSS = `
.cg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(10,12,32,.92);color:#fff;font-family:'Fredoka','Baloo 2','Trebuchet MS',system-ui,sans-serif;
 padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));overflow:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-user-select:none;user-select:none}
.cg[hidden]{display:none}
.cg-card{width:min(92vw,460px);max-height:100%;display:flex;flex-direction:column;gap:clamp(6px,1.6vmin,12px);align-items:center;text-align:center;margin:auto}
.cg-ico{width:clamp(44px,12vmin,72px);height:clamp(44px,12vmin,72px);flex:none}
.cg h2{margin:0;font-size:clamp(20px,5.2vmin,30px);line-height:1.15}
.cg p{margin:0;font-size:clamp(14px,3.4vmin,18px);line-height:1.35;opacity:.95}
.cg ol{margin:0;padding:0 0 0 1.2em;text-align:left;font-size:clamp(13px,3.2vmin,16px);line-height:1.35;opacity:.92}
.cg-btns{display:flex;flex-direction:column;gap:10px;width:100%;margin-top:4px}
.cg button{font:inherit;font-weight:700;color:#fff;border:3px solid #fff;border-radius:999px;min-height:48px;padding:10px 22px;font-size:clamp(16px,4vmin,22px);background:#2f7bff;cursor:pointer;touch-action:manipulation;box-shadow:0 4px 0 rgba(0,0,0,.35)}
.cg button.ghost{background:rgba(255,255,255,.14)} .cg button:active{transform:translateY(2px)}
.cg button:focus-visible{outline:4px solid #ffd23f;outline-offset:2px}
@media (orientation:landscape) and (max-height:480px){.cg-card{flex-direction:row;flex-wrap:wrap;justify-content:center;width:min(94vw,820px);text-align:left;align-items:center;column-gap:16px}.cg-body{flex:1 1 320px;display:flex;flex-direction:column;gap:6px}.cg-btns{flex:1 1 240px;max-width:320px}}
.cg-body{display:flex;flex-direction:column;gap:inherit;align-items:inherit;width:100%}
`;
const ICON = '<svg class="cg-ico" viewBox="0 0 64 64" aria-hidden="true"><rect x="6" y="16" width="38" height="32" rx="8" fill="#fff"/><path d="M44 28l14-8v24l-14-8z" fill="#fff"/><circle cx="25" cy="32" r="8" fill="#2f7bff"/></svg>';
let cssDone = false;

/**
 * Layar izin kamera. Panggil dari handler tap tombol "pakai kamera".
 * opts: { session, afterOpen?: async () => void, env? }
 * Mengembalikan Promise<'ok'|'skip'>. Tombol "Coba lagi" memanggil ulang session.open() (tidak macet).
 */
export function askCamera({ session, afterOpen = null, env = session.env, doc = globalThis.document, autoGranted = true, note = '' }) {
  if (!cssDone) { const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st); cssDone = true; }
  const root = doc.createElement('div'); root.className = 'cg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.id = 'cam-gate'; doc.body.appendChild(root);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return new Promise((resolve) => {
    let busy = false, done = false;
    const finish = (v) => { if (done) return; done = true; root.remove(); resolve(v); };
    const view = (html, btns) => {
      root.innerHTML = `<div class="cg-card">${ICON}<div class="cg-body">${html}</div><div class="cg-btns">${btns.map((b) => `<button type="button" data-a="${b.a}" class="${b.cls || ''}">${esc(b.t)}</button>`).join('')}</div></div>`;
      root.dataset.state = (/data-s="([\w-]+)"/.exec(html) || [])[1] || '';
      root.querySelectorAll('button').forEach((b) => (b.onclick = () => act(b.dataset.a)));
      const first = root.querySelector('button'); if (first && !busy) { try { first.focus({ preventScroll: true }); } catch (_) {} }
    };
    const pre = () => view(`<h2 data-s="pre">Izinkan kamera ya</h2><p>Kamera dipakai untuk membaca gerakan badanmu di game ini. Video tidak dikirim ke mana pun, hanya dibaca di perangkatmu.</p>${note ? `<p>${esc(note)}</p>` : ''}`, [{ a: 'allow', t: 'Izinkan Kamera' }, { a: 'skip', t: 'Coba tanpa kamera', cls: 'ghost' }]);
    const wait = (msg) => view(`<h2 data-s="wait">${esc(msg)}</h2><p>Jika muncul pertanyaan dari browser, ketuk Izinkan.</p>`, [{ a: 'skip', t: 'Coba tanpa kamera', cls: 'ghost' }]);
    const fail = (err) => {
      const c = classifyCamError(err, env);
      view(`<h2 data-s="err-${c.kind}">${esc(c.title)}</h2><p>${esc(c.text)}</p><p style="opacity:.7;font-size:.8em">Kode: ${esc((err && err.name) || '-')} · <a href="../cek-kamera/" style="color:#ffd23f">Cek kamera</a></p>${c.steps.length ? `<ol>${c.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}`, [{ a: 'allow', t: c.kind === 'inapp' ? 'Coba lagi' : 'Coba lagi' }, { a: 'skip', t: 'Coba tanpa kamera', cls: 'ghost' }]);
    };
    async function act(a) {
      if (a === 'skip') { session.stop(); return finish('skip'); }
      if (a !== 'allow' || busy) return;
      busy = true; wait('Meminta izin kamera...');
      const hint = setInterval(() => { const el = root.querySelector('.cg-body'); if (el && root.querySelector('[data-s="wait"]') && !el.querySelector('.cg-stage')) { const t = doc.createElement('p'); t.className = 'cg-stage'; t.style.opacity = '.7'; t.style.fontSize = '.8em'; el.appendChild(t); } const t = root.querySelector('.cg-stage'); if (t) t.textContent = 'Tahap: ' + (session.stage || '-'); }, 1000);
      try {
        for (let n = 0; ; n++) { // dipanggil langsung dari tap; terbuka tanpa gambar = coba pengaturan lain otomatis
          try { await session.open(); break; } catch (e) { if (done || !e.noFrames || n >= 1) throw e; }
        }
        if (done) { session.stop(); return; }
        if (afterOpen) { wait('Memuat pembaca gerakan...'); try { await afterOpen(); } catch (e) { throw Object.assign(new Error('model'), { name: 'ModelLoadError', cause: e }); } }
        busy = false; return finish('ok');
      } catch (e) { busy = false; if (done) return; fail(e); } finally { clearInterval(hint); }
    }
    pre();
    if (autoGranted) permissionState(session.nav).then((s) => { if (s === 'granted' && !busy && !done) act('allow'); });
    root.__act = act; // untuk tes
  });
}
