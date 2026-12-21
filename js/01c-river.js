'use strict';
// ===== ステージ「河川敷」：大雨の日の、川ぞいの広い街（560m 四方）=====
//  まん中を南北に広い川（はば 48m・腰まで水）。両岸に草の河川敷（24m）、そのそとに高い堤防（4.6m）。
//  堤防は 町側の坂・天端（上の道）・川側の坂 の3つ。町の道の続きのところだけ堤防が切れていて（陸閘）、そこから河川敷へ出られる。
//  大きな橋（塔とケーブルのある橋）と、細い歩道橋。片方の町は低い所が冠水していて、もう片方には建物のくずれた区画がある。
//  見た目は js/06e-river.js。当たり判定は今までの部品（坂 ramp・台 levee・水 M.water・がれき M.rub）の組み合わせ
const RIV = { H: 4.6, half: 6, bed: 6, slope: 2, crest: 2 };

function inFlood(x, y) { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); return inb(cx, cy) && M.water[cidx(cx, cy)] === 3; }
function zoneAt(x, y) { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); return M.zone && inb(cx, cy) ? M.zone[cidx(cx, cy)] : 0; }

function genRiver() {
  const c = Math.floor(N / 2) + rint(-5, 5);
  const wx0 = c - RIV.half, wx1 = c + RIV.half;              // 水 [wx0, wx1)
  const bW0 = wx0 - RIV.bed, bE1 = wx1 + RIV.bed;            // 河川敷 [bW0, wx0) と [wx1, bE1)
  const rW0 = bW0 - RIV.slope, cW0 = rW0 - RIV.crest, tW0 = cW0 - RIV.slope;   // 西の堤防：町側の坂 tW0・天端 cW0・川側の坂 rW0
  const rE0 = bE1, cE0 = rE0 + RIV.slope, tE0 = cE0 + RIV.crest, tE1 = tE0 + RIV.slope;
  const X0 = tW0 - 1, X1 = tE1 + 1;                          // 町から外す帯（堤防の外の1マスは道）
  M.zone = new Uint8Array(N * N);   // 1 河川敷・2 堤防・3 橋へ続く道

  // 1. 帯にかかる区画と建物をどけて、帯の外に残った分は家を建てなおす（堤防ぞいの道は 2マス）
  const gone = M.blocks.filter(b => b.x1 > X0 && b.x0 < X1);
  const inGone = o => gone.some(b => o.cx < b.x1 && o.cx + o.cw > b.x0 && o.cy < b.y1 && o.cy + o.ch > b.y0);
  for (const ob of M.blds) if (inGone(ob) || (ob.cx + ob.cw > X0 && ob.cx < X1)) { for (let j = 0; j < ob.ch; j++) for (let i = 0; i < ob.cw; i++) M.grid[cidx(ob.cx + i, ob.cy + j)] = null; ob.dead = 1; }
  M.blds = M.blds.filter(ob => !ob.dead);
  for (const b of gone) for (let j = b.y0; j < b.y1; j++) for (let i = b.x0; i < b.x1; i++) M.lot[cidx(i, j)] = 0;
  M.blocks = M.blocks.filter(b => !gone.includes(b));
  for (const b of gone) for (const [a0, a1] of [[b.x0, Math.min(b.x1, X0 - 1)], [Math.max(b.x0, X1 + 1), b.x1]]) {
    if (a1 - a0 < 4) continue;
    const nb = { x0: a0, y0: b.y0, x1: a1, y1: b.y1, yard: false };
    M.blocks.push(nb);
    for (let j = nb.y0; j < nb.y1; j++) for (let i = nb.x0; i < nb.x1; i++) M.lot[cidx(i, j)] = 1;
    splitBlock(a0, b.y0, a1 - a0, b.y1 - b.y0, 0);
  }

  // 2. 橋と陸閘の行：町の横の道（M.ys のすき間）の続きにする
  const gaps = gapsOf(M.ys || []).filter(g => g[1] - g[0] >= 2 && g[0] > 3 && g[1] < N - 3);
  const nearG = (f, not) => { let best = null; for (const g of gaps) { if (not && not.includes(g)) continue; if (!best || Math.abs((g[0] + g[1]) / 2 - N * f) < Math.abs((best[0] + best[1]) / 2 - N * f)) best = g; } return best; };
  const mg = nearG(0.32) || [Math.floor(N * 0.32), Math.floor(N * 0.32) + 3];
  const fg = nearG(0.74, [mg]) || [Math.floor(N * 0.74), Math.floor(N * 0.74) + 2];
  const main = [mg[0], Math.max(mg[1], mg[0] + 3)], foot = [fg[0], Math.min(fg[1], fg[0] + 2)];
  const open = new Uint8Array(N);   // 1 橋・2 陸閘
  for (let y = main[0]; y < main[1]; y++) open[y] = 1;
  for (let y = foot[0]; y < foot[1]; y++) open[y] = 1;
  const rest = gaps.filter(g => g !== mg && g !== fg && Math.abs(g[0] - main[0]) > 9 && Math.abs(g[0] - foot[0]) > 9);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(RNG() * (i + 1)); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
  const gates = [];
  for (const g of rest) { if (gates.length >= 3) break; if (gates.some(q => Math.abs(q[0] - g[0]) < 12)) continue; gates.push([g[0], Math.min(g[1], g[0] + 2)]); }
  for (const [a, b] of gates) for (let y = a; y < b; y++) open[y] = 2;

  // 3. 川・河川敷・堤防
  for (let y = 0; y < N; y++) {
    for (let x = X0; x < X1; x++) M.lot[cidx(x, y)] = 0;
    for (let x = bW0; x < bE1; x++) {
      const i = cidx(x, y);
      if (x >= wx0 && x < wx1) M.water[i] = open[y] === 1 ? 2 : 1;
      else M.zone[i] = open[y] === 1 ? 3 : 1;
    }
    if (open[y] === 1) for (let x = tW0; x < tE1; x++) { const i = cidx(x, y); if (!M.water[i]) M.zone[i] = 3; }
  }
  const runs = []; let s = -1;
  for (let y = 0; y <= N; y++) { const cl = y < N && !open[y]; if (cl && s < 0) s = y; if (!cl && s >= 0) { runs.push([s, y]); s = -1; } }
  const L = [];
  for (const [y0, y1] of runs) {
    const h = y1 - y0, ex = { levee: 1 };
    L.push(addTerr(tW0, y0, RIV.slope, h, RIV.H, 'ramp', Object.assign({ dir: 0, h0: 0, side: 'W', face: 'town' }, ex)));
    L.push(addTerr(cW0, y0, RIV.crest, h, RIV.H, 'levee', { side: 'W' }));
    L.push(addTerr(rW0, y0, RIV.slope, h, RIV.H, 'ramp', Object.assign({ dir: 2, h0: 0, side: 'W', face: 'river' }, ex)));
    L.push(addTerr(rE0, y0, RIV.slope, h, RIV.H, 'ramp', Object.assign({ dir: 0, h0: 0, side: 'E', face: 'river' }, ex)));
    L.push(addTerr(cE0, y0, RIV.crest, h, RIV.H, 'levee', { side: 'E' }));
    L.push(addTerr(tE0, y0, RIV.slope, h, RIV.H, 'ramp', Object.assign({ dir: 2, h0: 0, side: 'E', face: 'town' }, ex)));
    for (let y = y0; y < y1; y++) for (const [a, b] of [[tW0, bW0], [bE1, tE1]]) for (let x = a; x < b; x++) M.zone[cidx(x, y)] = 2;
  }

  // 4. 大きな橋の塔（橋の両わき・水の中に1マスずつ、4本）
  const pyl = [];
  for (const px of [wx0 + 1, wx1 - 2]) for (const py of [main[0] - 1, main[1]]) if (py >= 0 && py < N) pyl.push(addTerr(px, py, 1, 1, 26, 'pylon'));

  // 5. 河川敷の消波ブロックの山（身をかくせる低い物）
  const bedX = [[bW0, wx0], [wx1, bE1]], want = Math.round(N / 9);
  let nb = 0;
  for (let t = 0; t < 600 && nb < want * 2; t++) {
    const [a, b] = bedX[t % 2], x = RNG() < 0.55 ? (t % 2 ? a : b - 1) : rint(a, b - 1), y = rint(2, N - 3);
    if (open[y] === 1 || (y > 0 && open[y - 1] === 1) || (y < N - 1 && open[y + 1] === 1)) continue;
    let ok = true; for (let j = -2; j <= 2 && ok; j++) for (let i = -1; i <= 1; i++) { const q = inb(x + i, y + j) && M.grid[cidx(x + i, y + j)]; if (q && q.kind === 'block') { ok = false; break; } }
    if (!ok || M.grid[cidx(x, y)]) continue;
    const ob = addBld(x, y, 1, 1, 1, 'block'); ob.hgt = 1.6 + RNG() * 0.5; ob.max = ob.hp = 260; nb++;
  }

  // 6. 冠水：どちらかの町の、堤防に近い低い所（道と庭。建物の中はぬらさない）
  const fW = RNG() < 0.5, fy0 = Math.floor(N * 0.46), fy1 = N - 1;
  const fx0 = fW ? Math.max(1, X0 - 24) : X1, fx1 = fW ? X0 : Math.min(N - 1, X1 + 24);
  for (let y = fy0; y < fy1; y++) for (let x = fx0; x < fx1; x++) {
    const i = cidx(x, y); if (M.grid[i] || M.water[i]) continue;
    const d = fW ? X0 - x : x - X1, edge = 13 + 6 * Math.sin(y * 0.19) + 4 * Math.sin(y * 0.071 + 1.3) - Math.max(0, fy0 + 10 - y) * 1.2;
    if (d < edge) M.water[i] = 3;
  }

  // 7. がれきの区画：冠水の反対の町。建物はくずれて、何棟かは壁だけ残る
  const rx = fW ? Math.floor((X1 + N) / 2) : Math.floor(X0 / 2), ry = Math.floor(N * (0.17 + RNG() * 0.12)), R = 14;
  const fell = M.blds.filter(ob => (ob.kind === 'house' || ob.kind === 'tower') && Math.hypot(ob.cx + ob.cw / 2 - rx, ob.cy + ob.ch / 2 - ry) < R * (0.75 + 0.5 * hashR(ob.seed)));
  for (const ob of fell) {
    for (let j = 0; j < ob.ch; j++) for (let i = 0; i < ob.cw; i++) { const k = cidx(ob.cx + i, ob.cy + j); M.grid[k] = null; M.rub[k] = 1; }
    ob.dead = 1;
  }
  M.blds = M.blds.filter(ob => !ob.dead);
  for (const ob of fell) {
    const tw = ob.kind === 'tower';
    if (RNG() > (tw ? 0.75 : 0.4)) continue;
    const r = addBld(ob.cx, ob.cy, ob.cw, ob.ch, 1, 'ruin');
    r.hgt = tw ? 2.6 + RNG() * Math.min(10, ob.fl * 3.2 - 3) : 1.3 + RNG() * 1.6; r.was = ob.kind; r.fl0 = ob.fl;
    r.max = r.hp = ob.cw * ob.ch * 22 + 30;
  }

  M.river = { c, wx0, wx1, bW0, bE1, rW0, cW0, tW0, rE0, cE0, tE0, tE1, X0, X1, main, foot, gates, open, levees: L, pylons: pyl,
    flood: { W: fW, x0: fx0, x1: fx1, y0: fy0, y1: fy1 }, ruin: { x: rx, y: ry, R } };
}
function hashR(n) { const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); }

// 字幕の場所の名前
function riverPlace(x, y) {
  const R = M.river; if (!R) return '住宅街';
  const cx = Math.floor(x / CS), cy = Math.floor(y / CS);
  if (cy >= R.main[0] - 1 && cy <= R.main[1] && cx >= R.tW0 && cx < R.tE1) return '大橋';
  const z = zoneAt(x, y);
  if (inWater(x, y) || z === 1) return '河川敷';
  if (z === 2) return '堤防';
  if (Math.hypot(cx - R.ruin.x, cy - R.ruin.y) < R.ruin.R + 3) return 'がれきの区画';
  if (inFlood(x, y)) return '冠水した通り';
  return '川ぞいの住宅街';
}
