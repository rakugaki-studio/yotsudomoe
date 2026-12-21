'use strict';
// ===== ステージの高低差とギミック =====
// ・高台：街区ひとつを2段の台にする（1段目 4.2m・2段目 7.6m）。坂でのぼれる。ジャンプでも1段目には届く
// ・運河：区画のあいだの道の1本が水路になる。水の中は足がおそく、交差点が橋
// ・跳躍台：背の高い建物や高台のそばの道にある。のると空へ大きく跳ぶ
// ・ドラム缶：撃つと爆ぜる（近くの缶にもうつる）。爆ぜさせた人の攻撃になる
const TERR_H = [4.2, 7.6];
const PAD_V = 23;        // 跳躍台の上向きの速さ（約10m）
const DRUM_R = 6.5;      // ドラム缶の爆ぜる範囲
const RAMP_TOP = 1.2;    // 坂の上のはしの平らな所

// 坂の上の面の高さ。dir：0＝+x へのぼる・1＝+y・2＝-x・3＝-y
function rampAt(ob, x, y) {
  let s, L = ob.dir === 0 || ob.dir === 2 ? ob.w : ob.h;   // s：のぼり口からの距離
  if (ob.dir === 0) s = x - ob.x; else if (ob.dir === 2) s = ob.x + ob.w - x;
  else if (ob.dir === 1) s = y - ob.y; else s = ob.y + ob.h - y;
  return ob.h0 + (ob.hgt - ob.h0) * clamp(s / (L - RAMP_TOP), 0, 1);   // 上のはし RAMP_TOP m は平ら（台へそのまま歩いて上がれる）
}
// 坂ののぼり口（坂の外 1.5m）とのぼる向き
function rampFoot(b) {
  const d = [[1, 0], [0, 1], [-1, 0], [0, -1]][b.dir];
  const x = b.dir === 0 ? b.x - 1.5 : b.dir === 2 ? b.x + b.w + 1.5 : b.x + b.w / 2, y = b.dir === 1 ? b.y - 1.5 : b.dir === 3 ? b.y + b.h + 1.5 : b.y + b.h / 2;
  return { x, y, dx: d[0], dy: d[1] };
}
function addTerr(cx, cy, cw, ch, hgt, kind, extra) {
  const ob = addBld(cx, cy, cw, ch, 1, kind);
  ob.hgt = hgt; ob.max = ob.hp = 1e9;   // こわれない
  return Object.assign(ob, extra || {});
}
function inWater(x, y) { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); return inb(cx, cy) && M.water[cidx(cx, cy)] === 1; }

function genFeatures(stage) {
  if (stage === 'river' && typeof genRiver === 'function') { genRiver(); genPads(); genDrums(); return; }   // 河川敷：川・堤防・橋・冠水・がれきの区画（01c-river.js）
  genCanal(stage);
  genTerraces(stage);
  genPads();
  genDrums();
}
const gapsOf = cuts => { const g = []; for (let i = 0; i + 1 < cuts.length; i++) g.push([cuts[i][1], cuts[i + 1][0]]); return g; };

// ----- 運河 -----
function genCanal(stage) {
  if (!M.xs || !M.ys) return;
  const horiz = RNG() < 0.5, along = horiz ? M.ys : M.xs, cross = horiz ? M.xs : M.ys;
  const mid = g => (g[0] + g[1]) / 2 / N;
  const gs = gapsOf(along).filter(g => g[1] - g[0] >= 2 && ((mid(g) > 0.14 && mid(g) < 0.34) || (mid(g) > 0.66 && mid(g) < 0.86)));
  if (!gs.length) return;
  const [a, b] = gs[Math.floor(RNG() * gs.length)];
  // 横切る道（交差点）は橋。ひとつおきに必ず橋、ほかもたいてい橋
  const cg = gapsOf(cross); cg.unshift([0, cross[0][0]]); cg.push([cross[cross.length - 1][1], N]);
  const br = new Uint8Array(N);
  cg.forEach(([p, q], i) => { if (i === 0 || i === cg.length - 1 || i % 2 === 1 || RNG() < 0.6) for (let k = p; k < q; k++) br[k] = 1; });
  for (let s = a; s < b; s++) for (let t = 0; t < N; t++) {
    const cx = horiz ? t : s, cy = horiz ? s : t, i = cidx(cx, cy);
    if (M.grid[i] || M.lot[i] === 3) continue;
    M.water[i] = br[t] ? 2 : 1;
  }
  M.canal = { horiz, a, b };
}

// ----- 高台 -----
function genTerraces(stage) {
  const m = M.mall, nearMall = b => m && b.x1 > m.cx0 - 4 && b.x0 < m.cx1 + 4 && b.y1 > m.cy0 - 4 && b.y0 < m.cy1 + 4;
  const cand = M.blocks.filter(b => !b.yard && !b.mall && b.x1 - b.x0 >= 7 && b.y1 - b.y0 >= 7 && b.x0 > 2 && b.y0 > 2 && b.x1 < N - 2 && b.y1 < N - 2 && !nearMall(b));
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(RNG() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
  const want = stage === 'mall' ? 2 : 3, picked = [];
  for (const b of cand) {
    if (picked.length >= want) break;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    if (picked.some(p => Math.hypot((p.x0 + p.x1) / 2 - cx, (p.y0 + p.y1) / 2 - cy) < N * 0.3)) continue;
    picked.push(b);
  }
  for (const b of picked) buildTerrace(b);
}
function clearBlock(b) {
  const hit = o => o.cx < b.x1 && o.cx + o.cw > b.x0 && o.cy < b.y1 && o.cy + o.ch > b.y0;
  for (const o of M.blds) if (hit(o)) for (let j = 0; j < o.ch; j++) for (let i = 0; i < o.cw; i++) M.grid[cidx(o.cx + i, o.cy + j)] = null;
  M.blds = M.blds.filter(o => !hit(o));
}
function buildTerrace(b) {
  clearBlock(b); b.terr = true;
  const x0 = b.x0 + 1, y0 = b.y0 + 1, x1 = b.x1 - 1, y1 = b.y1 - 1, w = x1 - x0, h = y1 - y0;   // まわり1マスは歩道
  const used = new Uint8Array(w * h), mark = (cx, cy, cw, ch) => { for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) used[(cy - y0 + j) * w + (cx - x0 + i)] = 1; };
  const free = (cx, cy, cw, ch) => { for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const X = cx - x0 + i, Y = cy - y0 + j; if (X < 0 || Y < 0 || X >= w || Y >= h || used[Y * w + X]) return false; } return true; };
  const T = { x0, y0, x1, y1, ramps: [], tier2: null };
  // 1段目へのぼる坂：長い向きの両はし。大きければ横にも1本（幅2マス・長さ3マス）
  const sides = w >= h ? [2, 0] : [3, 1];
  if (Math.max(w, h) >= 8 && RNG() < 0.6) sides.push(w >= h ? (RNG() < 0.5 ? 1 : 3) : (RNG() < 0.5 ? 0 : 2));
  for (const sd of sides) {   // sd：坂を置く辺（0 西・1 北・2 東・3 南）。のぼる向きは内側
    const vert = sd === 0 || sd === 2, L = 3, Wd = 2;
    const along = vert ? h : w; if (along < Wd + 2) continue;
    const p = rint(1, along - Wd - 1);
    const cx = sd === 0 ? x0 : sd === 2 ? x1 - L : x0 + p, cy = sd === 1 ? y0 : sd === 3 ? y1 - L : y0 + p;
    const cw = vert ? L : Wd, ch = vert ? Wd : L, dir = sd === 0 ? 0 : sd === 2 ? 2 : sd === 1 ? 1 : 3;
    if (!free(cx, cy, cw, ch)) continue;
    mark(cx, cy, cw, ch); T.ramps.push(addTerr(cx, cy, cw, ch, TERR_H[0], 'ramp', { dir, h0: 0 }));
  }
  // 2段目：すみに3×3。1段目から幅1・長さ2の坂
  if (w >= 6 && h >= 6 && RNG() < 0.8) {
    const corners = [[x0, y0], [x1 - 3, y0], [x0, y1 - 3], [x1 - 3, y1 - 3]];
    for (let k = corners.length - 1; k > 0; k--) { const j = Math.floor(RNG() * (k + 1)); const t = corners[k]; corners[k] = corners[j]; corners[j] = t; }
    for (const [tx, ty] of corners) {
      if (!free(tx, ty, 3, 3)) continue;
      const east = tx > x0, rx = east ? tx - 2 : tx + 3, ry = ty + 1;   // 坂は2段目の内側の横
      if (!free(rx, ry, 2, 1)) continue;
      mark(tx, ty, 3, 3); mark(rx, ry, 2, 1);
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) addTerr(tx + i, ty + j, 1, 1, TERR_H[1], 'terrace', { tier: 2 });
      T.ramps.push(addTerr(rx, ry, 2, 1, TERR_H[1], 'ramp', { dir: east ? 0 : 2, h0: TERR_H[0] }));
      T.tier2 = { x0: tx, y0: ty, x1: tx + 3, y1: ty + 3 };
      break;
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!used[j * w + i]) addTerr(x0 + i, y0 + j, 1, 1, TERR_H[0], 'terrace', { tier: 1 });
  M.terr.push(T);
}

// ----- 跳躍台 -----
function genPads() {
  const want = Math.round(N * N / 1000), tall = new Set();
  for (const b of M.blds) if ((b.kind === 'tower' && b.fl >= 4) || b.kind === 'terrace' || b.kind === 'levee') tall.add(b);
  for (let tries = 0; tries < 3000 && M.pads.length < want; tries++) {
    const cx = rint(2, N - 3), cy = rint(2, N - 3), i = cidx(cx, cy);
    if (M.grid[i] || M.water[i] || M.lot[i] === 3) continue;
    let tgt = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const o = inb(cx + dx, cy + dy) && M.grid[cidx(cx + dx, cy + dy)]; if (o && tall.has(o)) { tgt = [dx, dy]; break; } }
    if (!tgt) continue;
    const x = (cx + 0.5) * CS, y = (cy + 0.5) * CS;
    if (M.pads.some(p => Math.hypot(p.x - x, p.y - y) < 40)) continue;
    M.pads.push({ x, y, a: Math.atan2(tgt[1], tgt[0]) });
  }
}

// ----- ドラム缶 -----
function genDrums() {
  const want = Math.round(N * N / 650);
  let groups = 0;
  for (let tries = 0; tries < 4000 && groups < want; tries++) {
    const cx = rint(2, N - 3), cy = rint(2, N - 3), i = cidx(cx, cy);
    if (M.grid[i] || M.water[i] || M.lot[i] === 3 || !M.lot[i]) continue;   // 敷地の中の空いたマス（建物の陰）
    let wall = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = inb(cx + dx, cy + dy) && M.grid[cidx(cx + dx, cy + dy)]; if (o && o.kind !== 'terrace' && o.kind !== 'ramp') wall = true; }
    if (!wall) continue;
    const x = (cx + 0.5) * CS, y = (cy + 0.5) * CS;
    if (M.pads.some(p => Math.hypot(p.x - x, p.y - y) < 8) || M.drums.some(d => Math.hypot(d.x - x, d.y - y) < 30)) continue;
    const n = rint(2, 4);
    for (let k = 0; k < n; k++) {
      const a = k * 2.1 + RNG(), r = k ? 1.0 : 0, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (circleHits(px, py, 0.45)) continue;
      M.drums.push({ x: px, y: py, hp: 16, alive: true, hitT: -9, boomAt: 0, by: null, g: 'drum', gas: RNG() < 0.25 });
    }
    groups++;
  }
}

// ===== 試合中 =====
// 1人ぶん（updUnit の終わり）：跳躍台
function featUnit(u) {
  if (!u.alive || u.air || u.z > 0.3 || !M.pads.length) return;
  if (S.t < (u.padT || -9) + 0.8) return;
  for (const p of M.pads) if ((u.x - p.x) * (u.x - p.x) + (u.y - p.y) * (u.y - p.y) < 1.6 * 1.6) { padLaunch(u, p); return; }
}
function padLaunch(u, p) {
  u.padT = S.t;
  // 向き：移動していればその向き（自分は移動キー、止まっていれば見ている向き）。上下は自分は見上げぐあい、AIはななめ上
  const A = aimOf(u), P = !!A, mv = Math.hypot(u.vx, u.vy);
  const a = P ? ((u.mvx || u.mvy) ? Math.atan2(u.mvy, u.mvx) : A.yaw) : mv > 2 ? Math.atan2(u.vy, u.vx) : p.a;
  const el = clamp(P ? flingEl(u) + 0.25 : 1.15, 0.3, 1.5), V = PAD_V * 1.15 * (0.6 + 0.4 * jumpMob(u));
  u.dash = null; u.air = true; u.jumps = 0; u.flingT = S.t;
  u.vz = Math.sin(el) * V; u.vx = Math.cos(a) * Math.cos(el) * V; u.vy = Math.sin(a) * Math.cos(el) * V;
  addFx({ k: 'pad', x: p.x, y: p.y, a, c: '#9fe8cf', fixed: true });
  notifyUnit(u, 'toast', '跳躍台');
}
// ドラム缶に当てる（弾・刃・爆発から）
function hitDrum(d, dmg, src, g) {
  if (!d.alive || dmg <= 0) return;
  d.hp -= dmg; d.hitT = S.t;
  if (src) { d.by = src; d.g = 'drum'; }
  if (d.hp <= 0 && !d.boomAt) d.boomAt = S.t + 0.05;
}
// 線分が缶に当たるか（弾の1歩ぶん）
function drumOnSeg(x0, y0, x1, y1, z) {
  if (z !== undefined && z > 1.25) return null;
  let best = null, bd = 1e9;
  for (const d of M.drums) {
    if (!d.alive) continue;
    const dd = segDist(d.x, d.y, x0, y0, x1, y1);
    if (dd < 0.55) { const t = Math.hypot(d.x - x0, d.y - y0); if (t < bd) { bd = t; best = d; } }
  }
  return best;
}
function drumTick() {
  for (const d of M.drums) if (d.alive && d.boomAt && S.t >= d.boomAt) drumBoom(d);
}
function drumBoom(d) {
  d.alive = false;
  const src = d.by && d.by.alive !== undefined ? d.by : null;
  for (const e of S.units) if (e.alive && Math.hypot(e.x - d.x, e.y - d.y) < DRUM_R + 1) e.envT = S.t;
  explode({ team: src ? src.team : -1, owner: src, dmg: d.gas ? 36 : 28, blast: d.gas ? DRUM_R + 1.5 : DRUM_R, smul: 1.2, g: 'drum', bld: 40, z: 0.6 }, d.x, d.y);
  for (const o of M.drums) if (o.alive && !o.boomAt && Math.hypot(o.x - d.x, o.y - d.y) < DRUM_R) { o.by = d.by; o.boomAt = S.t + 0.15 + Math.random() * 0.2; }   // となりの缶へうつる
  if (typeof addSmoke === 'function') addSmoke(d.x, d.y, 4, 6);
  if (typeof cast === 'function' && Math.random() < 0.5) cast('drum', {}, false, 25);
}
