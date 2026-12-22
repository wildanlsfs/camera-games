// Izin & pengambilan kamera yang ramah HP. Fungsi murni (mudah dites) + satu helper acquireCamera.
// Salinan setara ada di games/kart-race-turbo/js/cam-access.js (tiap game berdiri sendiri).

export type CamErrorKind =
  | 'denied' | 'nodevice' | 'busy' | 'insecure' | 'inapp' | 'unsupported' | 'overconstrained' | 'timeout' | 'unknown';

export interface CamErrorInfo {
  kind: CamErrorKind;
  title: string;
  message: string;
  steps: string[];
  /** true bila tombol "Coba lagi" masuk akal (tidak untuk halaman tanpa HTTPS / browser tanpa kamera). */
  canRetry: boolean;
}

export type Platform = 'ios' | 'android' | 'desktop';

export function detectPlatform(ua: string): Platform {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod/i.test(s)) return 'ios';
  if (/Android/i.test(s)) return 'android';
  return 'desktop';
}

/** Nama aplikasi bila UA berasal dari browser dalam-aplikasi (WebView) yang sering memblokir kamera; selain itu null. */
export function detectInAppBrowser(ua: string): string | null {
  const s = String(ua || '');
  if (/Instagram/i.test(s)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(s)) return 'Facebook';
  if (/WhatsApp/i.test(s)) return 'WhatsApp';
  if (/\bLine\//i.test(s)) return 'Line';
  if (/MicroMessenger/i.test(s)) return 'WeChat';
  if (/Messenger/i.test(s)) return 'Messenger';
  if (/Snapchat/i.test(s)) return 'Snapchat';
  if (/musical_ly|TikTok|BytedanceWebview/i.test(s)) return 'TikTok';
  if (/Telegram/i.test(s)) return 'Telegram';
  if (/Twitter/i.test(s)) return 'X (Twitter)';
  return null;
}

/** getUserMedia hanya jalan di HTTPS atau localhost. */
export function isSecureOrigin(loc: { protocol: string; hostname: string }, isSecureContext?: boolean): boolean {
  if (typeof isSecureContext === 'boolean') return isSecureContext;
  if (loc.protocol === 'https:') return true;
  return loc.hostname === 'localhost' || loc.hostname === '127.0.0.1' || loc.hostname === '[::1]';
}

export interface CamEnv {
  ua?: string;
  secure?: boolean;
  hasMediaDevices?: boolean;
}

function permissionSteps(platform: Platform): string[] {
  if (platform === 'ios') {
    return [
      'Ketuk ikon "aA" di bar alamat Safari, pilih "Pengaturan Situs Web".',
      'Ubah "Kamera" menjadi "Izinkan", lalu muat ulang halaman.',
      'Jika masih gagal: Pengaturan iPhone > Safari > Kamera > pilih "Tanya" atau "Izinkan".',
    ];
  }
  if (platform === 'android') {
    return [
      'Ketuk ikon gembok / pengaturan di sebelah alamat situs.',
      'Pilih "Izin" > "Kamera" > "Izinkan".',
      'Lalu ketuk "Coba lagi" (atau muat ulang halaman).',
    ];
  }
  return [
    'Klik ikon gembok / kamera di bar alamat.',
    'Ubah izin "Kamera" menjadi "Izinkan", lalu klik "Coba lagi".',
  ];
}

const errName = (err: unknown): string => {
  if (err && typeof err === 'object' && 'name' in err) return String((err as { name: unknown }).name);
  return '';
};

/** Pemetaan error getUserMedia -> pesan Indonesia yang spesifik. Murni (tanpa DOM). */
export function mapCameraError(err: unknown, env: CamEnv = {}): CamErrorInfo {
  const ua = env.ua || '';
  const platform = detectPlatform(ua);
  const inApp = detectInAppBrowser(ua);
  const name = errName(err);
  const openInBrowser = platform === 'ios'
    ? 'Buka tautan ini di Safari (ketuk ikon menu/titik tiga lalu "Buka di Safari").'
    : 'Buka tautan ini di Chrome (ketuk menu titik tiga lalu "Buka di browser").';

  if (env.secure === false) {
    return {
      kind: 'insecure', canRetry: false,
      title: 'Kamera butuh alamat aman (HTTPS)',
      message: 'Halaman ini dibuka lewat alamat tidak aman, jadi browser memblokir kamera.',
      steps: ['Buka game lewat alamat yang diawali https:// (atau localhost).', 'Sementara itu kamu tetap bisa main tanpa kamera.'],
    };
  }
  if (env.hasMediaDevices === false) {
    if (inApp) {
      return {
        kind: 'inapp', canRetry: false,
        title: `Kamera diblokir browser ${inApp}`,
        message: `Browser di dalam aplikasi ${inApp} biasanya tidak mengizinkan kamera.`,
        steps: [openInBrowser, 'Setelah terbuka di browser biasa, ketuk "Izinkan Kamera".'],
      };
    }
    return {
      kind: 'unsupported', canRetry: false,
      title: 'Browser ini tidak mendukung kamera',
      message: 'Browser kamu belum bisa mengakses kamera untuk game ini.',
      steps: [platform === 'ios' ? 'Pakai Safari versi terbaru.' : 'Pakai Chrome versi terbaru.', 'Atau main tanpa kamera.'],
    };
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (inApp) {
      return {
        kind: 'inapp', canRetry: true,
        title: `Kamera ditolak di browser ${inApp}`,
        message: `Browser di dalam aplikasi ${inApp} sering memblokir kamera walau kamu sudah mengizinkan.`,
        steps: [openInBrowser, ...permissionSteps(platform).slice(0, 1)],
      };
    }
    return {
      kind: 'denied', canRetry: true,
      title: 'Izin kamera ditolak',
      message: 'Game butuh kamera untuk membaca gerakan tubuhmu. Izin kamera sedang diblokir.',
      steps: permissionSteps(platform),
    };
  }
  if (name === 'SecurityError') {
    return {
      kind: inApp ? 'inapp' : 'insecure', canRetry: !!inApp,
      title: inApp ? `Kamera diblokir browser ${inApp}` : 'Kamera diblokir oleh browser',
      message: inApp ? `Browser di dalam aplikasi ${inApp} memblokir kamera.` : 'Browser menolak akses kamera untuk halaman ini (butuh HTTPS atau izin situs).',
      steps: inApp ? [openInBrowser] : ['Pastikan alamat diawali https://.', 'Cek pengaturan situs: kamera tidak boleh diblokir.'],
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      kind: 'nodevice', canRetry: true,
      title: 'Kamera tidak ditemukan',
      message: 'Perangkat ini tidak punya kamera yang bisa dipakai.',
      steps: ['Pastikan kamera depan berfungsi dan tidak ditutup.', 'Kamu tetap bisa main dengan keyboard atau sentuhan layar.'],
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      kind: 'busy', canRetry: true,
      title: 'Kamera tidak bisa dibuka',
      message: 'Kamera dipakai aplikasi lain, atau aplikasi browsernya belum diberi izin kamera oleh sistem.',
      steps: ['Tutup aplikasi kamera / video call / tab lain yang memakai kamera.', 'Di TV: buka Pengaturan > Aplikasi > (browser yang dipakai) > Izin > Kamera > Izinkan. Izin di halaman web saja belum cukup.', 'Cabut webcam, colok lagi, lalu buka ulang browser.'],
    };
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      kind: 'overconstrained', canRetry: true,
      title: 'Pengaturan kamera tidak cocok',
      message: 'Kamera di perangkat ini tidak mendukung pengaturan yang diminta.',
      steps: ['Ketuk "Coba lagi" (game akan memakai pengaturan kamera standar).'],
    };
  }
  if (name === 'CameraTimeout') {
    return {
      kind: 'timeout', canRetry: true,
      title: 'Kamera tidak merespons',
      message: 'Permintaan kamera tidak dijawab. Mungkin kotak izin belum kamu setujui.',
      steps: ['Cari kotak izin kamera di layar lalu pilih "Izinkan".', 'Lalu ketuk "Coba lagi".'],
    };
  }
  return {
    kind: 'unknown', canRetry: true,
    title: 'Kamera gagal dibuka',
    message: inApp ? `Browser di dalam aplikasi ${inApp} mungkin memblokir kamera.` : 'Terjadi masalah saat membuka kamera.',
    steps: inApp ? [openInBrowser] : ['Ketuk "Coba lagi".', 'Jika tetap gagal, muat ulang halaman atau main tanpa kamera.'],
  };
}

/** Urutan constraint dari yang paling disukai sampai yang paling longgar. Di HP: resolusi rendah dulu. */
export function cameraConstraintLadder(opts: { mobile: boolean; preferred?: MediaTrackConstraints }): MediaStreamConstraints[] {
  const low: MediaTrackConstraints = {
    facingMode: 'user',
    width: { ideal: 640 },
    height: { ideal: 480 },
    frameRate: { ideal: 30 },
  };
  const ladder: MediaStreamConstraints[] = [];
  if (!opts.mobile && opts.preferred) ladder.push({ video: opts.preferred, audio: false });
  ladder.push({ video: low, audio: false });
  ladder.push({ video: true, audio: false });
  return ladder;
}

export function isMobileUA(ua: string, maxTouchPoints = 0): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua || '') || (/Macintosh/i.test(ua || '') && maxTouchPoints > 1);
}

interface MediaDevicesLike { getUserMedia(c: MediaStreamConstraints): Promise<MediaStream>; enumerateDevices?: () => Promise<MediaDeviceInfo[]> }

/** Coba tiap constraint; hanya OverconstrainedError yang lanjut ke anak tangga berikutnya. */
export async function acquireCamera(md: MediaDevicesLike, ladder: MediaStreamConstraints[], timeoutMs = 0): Promise<MediaStream> {
  let lastErr: unknown = null;
  if (!timeoutMs) { // sudah diizinkan = tidak ada pertanyaan untuk dijawab, cukup tunggu sebentar
    timeoutMs = 60000;
    try { if ((await navigator.permissions.query({ name: 'camera' as PermissionName })).state === 'granted') timeoutMs = 12000; } catch (_) { /* tidak didukung */ }
  }
  const list = ladder.slice(); let devs = false;
  for (let i = 0; ; i++) {
    // Webcam USB di TV sering hanya terbuka bila diminta lewat deviceId-nya: coba satu per satu di akhir.
    if (i >= list.length) {
      if (devs || !md.enumerateDevices) break;
      devs = true;
      try { for (const d of await md.enumerateDevices()) if (d.kind === 'videoinput' && d.deviceId) list.push({ video: { deviceId: { exact: d.deviceId } }, audio: false }); } catch (_) { /* tanpa daftar perangkat */ }
      if (i >= list.length) break;
    }
    const c = list[i];
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      const pending = md.getUserMedia(c);
      const timeout = new Promise<never>((_, rej) => {
        timer = setTimeout(() => {
          timedOut = true;
          // Bila izin disetujui terlambat, lepaskan stream supaya kamera tidak menyala tanpa dipakai.
          pending.then((st) => st.getTracks().forEach((t) => t.stop()), () => {});
          const e = new Error('Camera permission timed out'); e.name = 'CameraTimeout'; rej(e);
        }, timeoutMs);
      });
      try { return await Promise.race([pending, timeout]); } finally { if (timer && !timedOut) clearTimeout(timer); }
    } catch (e) {
      lastErr = e;
      const n = errName(e);
      if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') { await new Promise((r) => setTimeout(r, 600)); continue; }
      if (n === 'CameraTimeout' && timeoutMs <= 12000) continue;
      if (n !== 'OverconstrainedError' && n !== 'ConstraintNotSatisfiedError') throw e;
    }
  }
  throw lastErr;
}
