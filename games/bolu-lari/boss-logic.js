// Logika Boss Bolu Hitam (murni, tanpa three.js, jadi bisa dites).
// Alur: masuk → aba-aba (jalur tujuan terkunci & ditandai merah) → pukulan melesat →
//   kena pemain = game over; meleset (pemain pindah jalur) = boss PUSING → pemain lompat/angkat tangan = boss kena pukul.
//   Boss kena 3 kali = kalah (hadiah bintang), lalu muncul lagi lebih cepat.
export const LANES = 3;
export const BOSS_CFG = {
  firstAt: 1000,    // jarak (m) boss pertama muncul
  every: 1000,      // boss berikutnya setiap sekian meter setelah boss sebelumnya pergi
  hp: 3,
  enter: 1.4,
  windup: [1.35, 0.85],   // [boss pertama, paling cepat]; makin sering kalah makin cepat
  windupStep: 0.12,
  punch: 0.28,
  dizzy: 4.2,       // lama pusing (boleh dipukul)
  dizzyArrive: 0.7, // boss butuh waktu mendekat sebelum bisa dipukul
  hurt: 0.9,
  defeated: 1.8,
  reward: 30,
};

export function createBoss({ random = Math.random, cfg = BOSS_CFG } = {}) {
  const b = {
    phase: 'idle', t: 0, hp: cfg.hp, lane: 1, target: 1, defeats: 0, nextAt: cfg.firstAt, punches: 0,
    get active() { return this.phase !== 'idle'; },
    get windupTime() { return Math.max(cfg.windup[1], cfg.windup[0] - this.defeats * cfg.windupStep); },
    get punchProgress() { return this.phase === 'punch' ? Math.min(1, this.t / cfg.punch) : 0; },
    get canBeHit() { return this.phase === 'dizzy' && this.t >= cfg.dizzyArrive; },
    reset() { this.phase = 'idle'; this.t = 0; this.hp = cfg.hp; this.nextAt = cfg.firstAt; this.defeats = 0; this.punches = 0; },
  };
  const go = (p) => { b.phase = p; b.t = 0; };

  /**
   * @param {number} dt
   * @param {{lane:number, jumped:boolean, protectedNow:boolean, clear:boolean}} c
   *   lane: jalur pemain (0-2); jumped: pemain baru melompat; protectedNow: perisai/roket/kebal aktif;
   *   dist: jarak tempuh (m); clear: boleh memunculkan boss (tidak ada pemakan kue/rintangan menjelang)
   * @returns {string[]} event: enter, windup, punch, hit-player, blocked, dodged, dizzy, recovered, boss-hit, defeated, leave
   */
  b.update = (dt, c) => {
    const ev = [];
    b.t += dt;
    switch (b.phase) {
      case 'idle':
        if (c.dist >= b.nextAt && c.clear) { b.hp = cfg.hp; b.lane = c.lane; b.punches = 0; go('enter'); ev.push('enter'); }
        break;
      case 'enter':
        if (b.t >= cfg.enter) { b.target = c.lane; go('windup'); ev.push('windup'); }
        break;
      case 'windup':
        if (b.t >= b.windupTime) { go('punch'); ev.push('punch'); }
        break;
      case 'punch':
        if (b.t >= cfg.punch) {
          b.punches++;
          if (c.lane === b.target) {
            if (c.protectedNow) { ev.push('blocked'); go('dizzy'); ev.push('dizzy'); }
            else { ev.push('hit-player'); go('idle'); b.nextAt = c.dist + cfg.every; }
          } else { ev.push('dodged'); go('dizzy'); ev.push('dizzy'); }
        }
        break;
      case 'dizzy':
        if (c.jumped && b.canBeHit) {
          b.hp--; ev.push('boss-hit');
          if (b.hp <= 0) { go('defeated'); b.defeats++; ev.push('defeated'); } else go('hurt');
        } else if (b.t >= cfg.dizzy) { b.target = c.lane; go('windup'); ev.push('recovered', 'windup'); }
        break;
      case 'hurt':
        if (b.t >= cfg.hurt) { b.target = c.lane; go('windup'); ev.push('windup'); }
        break;
      case 'defeated':
        if (b.t >= cfg.defeated) { go('idle'); b.nextAt = c.dist + cfg.every; ev.push('leave'); }
        break;
    }
    return ev;
  };
  return b;
}
