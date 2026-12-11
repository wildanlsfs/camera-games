// constants.js - ukuran lapangan & parameter bersama (1 unit = 1 meter).
// Sumbu: x = kiri(-)/kanan(+) dari kamera, y = atas, z: jaring di z=0, sisi PEMAIN z>0 (dekat kamera), sisi LAWAN z<0.
export const COURT = {
  length: 23.77, width: 8.23,          // garis tunggal (singles)
  halfL: 11.885, halfW: 4.115,
  doublesHalfW: 5.485,                 // garis ganda (hanya hiasan)
  serviceZ: 6.40,                      // garis servis dari jaring
  netH: 0.914, netHCenter: 0.914, netPostH: 1.07, netPostX: 5.0,
  runoffBack: 6.4, runoffSide: 3.66,
  lineW: 0.08,
};
export const COLORS = {
  player: 0x3aa0ff, opponent: 0xff8a3a, courtBlue: 0x2f6fb3, outerGreen: 0x3a8f5c, line: 0xffffff, ball: 0xd9f24a,
};
export const BALL_R = 0.11;            // radius tampil (bola asli 0.033, dibesarkan agar terlihat)
export const PHYS_R = 0.07;            // radius fisika (bounce saat y <= PHYS_R)
export const CHAR_H = 1.8;
// preset kamera siaran (dipakai main.js; boleh disetel)
export const CAMERA = { fov: 52, pos: [0, 6.6, 17.4], look: [0, 0.2, -3.0] };
