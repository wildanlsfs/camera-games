// scoring.js - tennis scoring (0-15-30-40-deuce-advantage), short set: first to `gamesToWin` games (default 3).
export function createScore(gamesToWin = 3, firstServer = 0) {
  return { games: [0, 0], pts: [0, 0], server: firstServer, gamesToWin, over: false, winner: -1, gameJustWon: -1, totalPoints: 0 };
}
/** Mutates and returns the state. side = index (0/1) who won the point. */
export function pointWon(s, side) {
  if (s.over) return s;
  s.gameJustWon = -1; s.totalPoints++;
  const o = 1 - side;
  s.pts[side]++;
  const p = s.pts[side], q = s.pts[o];
  if (p >= 4 && p - q >= 2) {
    s.games[side]++; s.pts = [0, 0]; s.gameJustWon = side; s.server = 1 - s.server;
    if (s.games[side] >= s.gamesToWin) { s.over = true; s.winner = side; }
  }
  return s;
}
const T = ['0', '15', '30', '40'];
/** Display text for each side, plus a status label ('', 'DEUCE', 'ADV KAMU', 'SET POINT'...). */
export function display(s, names = ['KAMU', 'LAWAN']) {
  const [a, b] = s.pts;
  let pts, status = '';
  if (a >= 3 && b >= 3) {
    if (a === b) { pts = ['40', '40']; status = 'DEUCE'; }
    else { const lead = a > b ? 0 : 1; pts = lead === 0 ? ['AD', '40'] : ['40', 'AD']; status = 'ADV ' + names[lead]; }
  } else pts = [T[Math.min(a, 3)], T[Math.min(b, 3)]];
  if (!s.over) {
    // set point / game point hints
    for (const i of [0, 1]) {
      const g = s.games[i] === s.gamesToWin - 1;
      const gp = (s.pts[i] >= 3 && s.pts[i] > s.pts[1 - i]);
      if (g && gp) status = 'SET POINT ' + names[i];
    }
  }
  return { pts, status };
}
