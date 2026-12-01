// DeviceMode: mode ringan untuk Android TV / ?lite=1, deteksi "frame kosong", dan panel diagnostik ?diag.
// ADITIF: tanpa TV dan tanpa ?lite=1, nilai constraint kamera / ukuran frame pose TIDAK berubah.
// (Salinan logika murni yang sama ada di games/bolu-lari/device-mode.js; jaga keduanya sinkron.)

type ParamsLike = string | { get(name: string): string | null } | Record<string, unknown> | null | undefined;

const ANDROID = /Android/i;
const TV_MARK = /BRAVIA|SmartTV|Smart-TV|GoogleTV|Google TV|AndroidTV|Chromecast|SHIELD(?! Tablet)|Large Screen|MiBOX|Mi Box/i;
const TV_AFT = /\bAFT[A-Z0-9]+\b/; // Fire TV, huruf besar
const TV_WORD = /\bTV\b/; // "TV" huruf besar, kata utuh

function getParam(params: ParamsLike, name: string): string | null {
  if (params == null) return null;
  if (typeof params === 'string') return new URLSearchParams(params).get(name);
  if (typeof (params as { get?: unknown }).get === 'function') return (params as { get(n: string): string | null }).get(name);
  const v = (params as Record<string, unknown>)[name];
  return v == null ? null : String(v);
}

/** true bila perangkat mirip TV (UA Android + penanda TV) atau ?lite=1. ?lite=0 memaksa false. */
export function isTvLike(ua: string | null | undefined, params?: ParamsLike): boolean {
  const lite = getParam(params, 'lite');
  if (lite === '0') return false;
  if (lite === '1') return true;
  const s = String(ua || '');
  if (!ANDROID.test(s)) return false;
  return TV_MARK.test(s) || TV_AFT.test(s) || TV_WORD.test(s);
}

/** Opsi mode ringan (hanya dipakai bila isTvLike true). Delegate Birds tetap CPU. */
export const liteOptions = {
  video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, min: 15 }, facingMode: 'user' } as MediaTrackConstraints,
  numPoses: 1,
  poseW: 256,
};

export const BLANK_HINT_ID = 'Gambar kamera tidak terbaca (layar hitam). Coba tutup aplikasi kamera lain atau pakai kamera USB.';
export const BLANK_AVG = 1.5;
export const BLANK_SAMPLES = 6;

export interface MeterLike { avg: number | null; at: number; gain: number; level: string }

/** 'blank': avg <= 1.5 selama >= 6 sampel LightMeter berturut-turut saat video berjalan. Hanya membaca meter. */
export class BlankWatch {
  private n = 0;
  private lastAt = -1;
  observe(meter: MeterLike | null, video: HTMLVideoElement | null): boolean {
    if (!meter || meter.at === this.lastAt) return this.blank;
    this.lastAt = meter.at;
    const playing = !!video && video.readyState >= 2 && video.videoWidth > 0;
    this.n = playing && meter.avg !== null && meter.avg !== undefined && meter.avg <= BLANK_AVG ? this.n + 1 : 0;
    return this.blank;
  }
  get blank(): boolean { return this.n >= BLANK_SAMPLES; }
}

export interface DiagInfo { numPoses: number; delegate: string; lite: boolean; poseW: number }
export interface Diag { noteDetect(ms: number): void }

/** Panel diagnostik; null kecuali ada parameter ?diag. */
export function createDiag(
  params: ParamsLike,
  ctx: { video: HTMLVideoElement; meter: () => MeterLike | null; blank: () => boolean; info: () => DiagInfo },
): Diag | null {
  if (getParam(params, 'diag') === null) return null;
  const el = document.createElement('pre');
  el.id = 'diag-panel';
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;margin:0;padding:8px 12px;background:rgba(0,0,0,.78);color:#9f9;font:600 20px/1.3 monospace;border-radius:8px;pointer-events:none;white-space:pre;max-width:60vw;overflow:hidden';
  document.body.appendChild(el);
  let frames = 0, poses = 0, detMs = 0, avgDet = 0, lastT = performance.now(), lastVT = -1;
  const v = ctx.video;
  const useRVFC = typeof v.requestVideoFrameCallback === 'function';
  if (useRVFC) { const cb = (): void => { frames++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
  setInterval(() => {
    const now = performance.now(), dt = (now - lastT) / 1000;
    if (!useRVFC && v.currentTime !== lastVT) { lastVT = v.currentTime; frames++; }
    const fps = frames / dt, pps = poses / dt;
    if (poses) avgDet = detMs / poses;
    frames = 0; poses = 0; detMs = 0; lastT = now;
    const m = ctx.meter(), info = ctx.info();
    el.textContent =
      `luma ${m && m.avg != null ? m.avg.toFixed(1) : '-'}  gain ${m ? m.gain.toFixed(2) : '-'}  level ${m ? m.level : '-'}\n` +
      `blank ${ctx.blank() ? 'YA' : 'tidak'}  video ${v.videoWidth}x${v.videoHeight}\n` +
      `fps video ${fps.toFixed(1)}  pose/dtk ${pps.toFixed(1)}  detect ${avgDet.toFixed(1)} ms\n` +
      `numPoses ${info.numPoses}  delegate ${info.delegate}  frame ${info.poseW}\n` +
      `lite ${info.lite ? 'AKTIF' : 'tidak'}  ${(navigator.userAgent.match(/\(([^)]*)\)/) || ['', navigator.userAgent])[1].slice(0, 50)}`;
  }, 500);
  return { noteDetect(ms: number) { poses++; detMs += ms; } };
}
