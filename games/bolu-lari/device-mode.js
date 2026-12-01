// device-mode.js — mode ringan untuk Android TV / ?lite=1, deteksi "frame kosong", dan panel diagnostik ?diag.
// ADITIF: tanpa TV dan tanpa ?lite=1, nilai constraint kamera / numPoses / ukuran frame pose TIDAK berubah.
// Tidak mengubah cam-light.js (LightMeter dibaca saja).

const ANDROID = /Android/i;
const TV_AFT = /\bAFT[A-Z0-9]+\b/; // Fire TV, huruf besar
const TV_MARK = /BRAVIA|SmartTV|Smart-TV|GoogleTV|Google TV|AndroidTV|Chromecast|SHIELD(?! Tablet)|Large Screen|MiBOX|Mi Box/i;
const TV_WORD = /\bTV\b/; // "TV" huruf besar, kata utuh (mis. "SHIELD Android TV")

function getParam(params, name) {
  if (params == null) return null;
  if (typeof params === 'string') return new URLSearchParams(params).get(name);
  if (typeof params.get === 'function') return params.get(name);
  return params[name] == null ? null : String(params[name]);
}

/** true bila perangkat mirip TV (UA Android + penanda TV) atau ?lite=1. ?lite=0 memaksa false. */
export function isTvLike(ua, params) {
  const lite = getParam(params, 'lite');
  if (lite === '0') return false;
  if (lite === '1') return true;
  ua = String(ua || '');
  if (!ANDROID.test(ua)) return false;
  if (!TV_MARK.test(ua) && !TV_AFT.test(ua) && !TV_WORD.test(ua)) return false;
  return true;
}

/** Opsi mode ringan. Hanya dipakai bila isTvLike() true. */
export const liteOptions = {
  video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, min: 15 }, facingMode: 'user' },
  numPoses: 1,
  poseW: 256,
};

export const BLANK_HINT_ID = 'Gambar kamera tidak terbaca (layar hitam). Coba tutup aplikasi kamera lain atau pakai kamera USB.';
export const BLANK_AVG = 1.5;
export const BLANK_SAMPLES = 6;

/** Status 'blank': avg <= 1.5 selama >= 6 sampel LightMeter berturut-turut saat video berjalan. Hanya membaca meter. */
export class BlankWatch {
  constructor() { this.n = 0; this.lastAt = -1; }
  /** panggil tiap frame; menghitung sampel baru saja (meter.at berubah). */
  observe(meter, video) {
    if (!meter || meter.at === this.lastAt) return this.blank;
    this.lastAt = meter.at;
    const playing = !!video && video.readyState >= 2 && video.videoWidth > 0;
    this.n = playing && meter.avg !== null && meter.avg !== undefined && meter.avg <= BLANK_AVG ? this.n + 1 : 0;
    return this.blank;
  }
  get blank() { return this.n >= BLANK_SAMPLES; }
}

/** Panel diagnostik; null kecuali ada parameter ?diag. info: { numPoses, delegate, lite, poseW, ... } (boleh fungsi). */
export function createDiag(params, ctx) {
  if (getParam(params, 'diag') === null) return null;
  const el = document.createElement('pre');
  el.id = 'diag-panel';
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;margin:0;padding:8px 12px;background:rgba(0,0,0,.78);color:#9f9;font:600 20px/1.3 monospace;border-radius:8px;pointer-events:none;white-space:pre;max-width:60vw;overflow:hidden';
  document.body.appendChild(el);
  let frames = 0, poses = 0, detMs = 0, fps = 0, pps = 0, avgDet = 0, lastT = performance.now(), lastVT = -1;
  const v = ctx.video;
  const useRVFC = v && typeof v.requestVideoFrameCallback === 'function';
  if (useRVFC) { const cb = () => { frames++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
  const d = {
    el,
    noteDetect(ms) { poses++; detMs += ms; },
    tick() {
      const now = performance.now(), dt = (now - lastT) / 1000;
      if (!useRVFC && v && v.currentTime !== lastVT) { lastVT = v.currentTime; frames++; }
      fps = frames / dt; pps = poses / dt; avgDet = poses ? detMs / poses : avgDet;
      frames = 0; poses = 0; detMs = 0; lastT = now;
      const m = ctx.meter ? ctx.meter() : null, info = ctx.info();
      el.textContent =
        `luma ${m && m.avg != null ? m.avg.toFixed(1) : '-'}  gain ${m ? m.gain.toFixed(2) : '-'}  level ${m ? m.level : '-'}\n` +
        `blank ${ctx.blank && ctx.blank() ? 'YA' : 'tidak'}  video ${v ? v.videoWidth : 0}x${v ? v.videoHeight : 0}\n` +
        `fps video ${fps.toFixed(1)}  pose/dtk ${pps.toFixed(1)}  detect ${avgDet.toFixed(1)} ms\n` +
        `numPoses ${info.numPoses ?? '-'}  delegate ${info.delegate ?? '-'}  frame ${info.poseW ?? '-'}\n` +
        `lite ${info.lite ? 'AKTIF' : 'tidak'}  ${(navigator.userAgent.match(/\(([^)]*)\)/) || [, navigator.userAgent])[1].slice(0, 50)}`;
    },
  };
  setInterval(() => d.tick(), 500);
  return d;
}
