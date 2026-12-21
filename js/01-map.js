'use strict';
// ===== マップ：街区の生成・当たり判定・視線・経路 =====
// マップの広さはステージごと（genMap で決める）。N・GS・C.MAP・C.N は試合のたびに変わる
const CS = C.CELL;
let N = C.N;
const N_MAX = 140;               // いちばん広いステージ（河川敷 560m）。経路探索の作業場はこの大きさで1回だけ作る
const STAGE_N = { river: 140, mall: 112 };  // ステージのマスの数（ないものは C.N0 = 105 → 420m）。商業施設は建物を広げたぶん少し広く
C.N0 = C.N;
const OOB = { type: 'edge' };   // マップの外
let GS = C.MAP / 6;              // 区画（A1〜F6）の1辺
const M = { grid: null, rub: null, blds: [], walls: [], floors: [], ver: 0 };

let RNG = Math.random;
function srand(seed) {
  let s = (seed >>> 0) || 123456789;
  RNG = function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const rint = (a, b) => Math.floor(a + (b - a + 1) * RNG());
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const cidx = (cx, cy) => cy * N + cx;
const inb = (cx, cy) => cx >= 0 && cy >= 0 && cx < N && cy < N;
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
function gridName(x, y) { const g = C.MAP / 6; return 'ABCDEF'[clamp(Math.floor(x / g), 0, 5)] + (clamp(Math.floor(y / g), 0, 5) + 1); }

function genMap(seed, stage) {
  srand(seed);
  N = C.N = STAGE_N[stage] || C.N0; C.MAP = N * CS; GS = C.MAP / 6;
  M.grid = new Array(N * N).fill(null); M.rub = new Uint8Array(N * N); M.lot = new Uint8Array(N * N); M.blds = []; M.walls = []; M.blocks = []; M.mall = null; M.wblk = new Uint8Array(N * N); M.ver++;
  M.water = new Uint8Array(N * N); M.pads = []; M.drums = []; M.terr = []; M.zone = null; M.river = null;
  M.floors = []; M.fcell = null;   // 2階の床・2階の店（商業施設）。genMall が作る
  genTown();
  if (stage === 'mall') genMall();
  if (typeof genFeatures === 'function') genFeatures(stage);   // 高台・運河・跳躍台・ドラム缶（01b-features.js）
}
function genTown() {
  const cuts = () => {
    const out = []; let p = rint(2, 3);
    while (p < N - 5) { const bs = rint(7, 11); let e = p + bs; if (e > N - 2) e = N - 2; if (e - p >= 4) out.push([p, e]); p = e + rint(2, 3); }
    return out;
  };
  const xs = cuts(), ys = cuts();
  M.xs = xs; M.ys = ys;
  for (const [x0, x1] of xs) for (const [y0, y1] of ys) {
    const yard = RNG() < 0.12;
    M.blocks.push({ x0, y0, x1, y1, yard });
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) M.lot[cidx(i, j)] = yard ? 2 : 1;
    if (yard) {   // コンテナ置き場
      const k = rint(3, 6);
      for (let i = 0; i < k; i++) {
        const w = RNG() < 0.5 ? 1 : 2, h = w === 1 ? 2 : 1, x = rint(x0 + 1, x1 - w - 1), y = rint(y0 + 1, y1 - h - 1);
        let free = true; for (let b = y - 1; b <= y + h; b++) for (let a = x - 1; a <= x + w; a++) if (inb(a, b) && M.grid[cidx(a, b)]) free = false;
        if (free) addBld(x, y, w, h, rint(1, 2), 'container');
      }
      continue;
    }
    splitBlock(x0, y0, x1 - x0, y1 - y0, 0);
  }
}
function splitBlock(x, y, w, h, dep) {
  const canX = w >= 7, canY = h >= 7;
  if ((canX || canY) && (dep < 1 || RNG() < 0.55)) {
    if (canX && (w >= h || !canY)) { const s = rint(3, w - 4); splitBlock(x, y, s, h, dep + 1); splitBlock(x + s + 1, y, w - s - 1, h, dep + 1); }
    else { const s = rint(3, h - 4); splitBlock(x, y, w, s, dep + 1); splitBlock(x, y + s + 1, w, h - s - 1, dep + 1); }
    return;
  }
  if (RNG() < 0.08) return;   // 空き地
  let bx = x, by = y, bw = w, bh = h;
  if (bw >= 4 && RNG() < 0.4) { bx++; bw--; } if (bw >= 4 && RNG() < 0.4) bw--;
  if (bh >= 4 && RNG() < 0.4) { by++; bh--; } if (bh >= 4 && RNG() < 0.4) bh--;
  const tall = bw * bh > 8 && RNG() < 0.45;
  addBld(bx, by, bw, bh, tall ? rint(4, 9) : rint(2, 3), tall ? 'tower' : 'house');
}
// ===== 商業施設：まん中に天井のある大きな2階建ての建物（2026-12-20 に 36×30 → 48×40 マスへ広げ、2階をつけた）=====
//  1階：外壁ぞいに2マスの通路、店の区画と3マスの通路、まん中は吹きぬけ（柱だけ）
//  2階：床の高さ MALL_F2（ジャンプでも届く）。外壁ぞいの回廊・区画のまわりの通路（区画の内側は2階の店）・通路をまたぐ橋。
//       通路の上は吹きぬけで、1階と撃ち合える。のぼるのは回廊の内側の坂（エスカレーター）か、ジャンプ
//  2階の床と2階の店は M.floors（高さの範囲のある箱）。groundAt・circleHits・wallRay・wallAtZ が見る
const MALL_W = 48, MALL_H = 40, MALL_F2 = 4.2, MALL_SLAB = 0.4;
function genMall() {
  const x0 = Math.floor((N - MALL_W) / 2), x1 = x0 + MALL_W, y0 = Math.floor((N - MALL_H) / 2), y1 = y0 + MALL_H;   // 外壁の内側をふくむ範囲（マス）。マップのまん中
  // 範囲とそのまわりの建物・区画をどける
  const pad = 2, hit = b => b.cx < x1 + pad && b.cx + b.cw > x0 - pad && b.cy < y1 + pad && b.cy + b.ch > y0 - pad;
  for (const b of M.blds) if (hit(b)) for (let j = 0; j < b.ch; j++) for (let i = 0; i < b.cw; i++) M.grid[cidx(b.cx + i, b.cy + j)] = null;
  M.blds = M.blds.filter(b => !hit(b));
  M.blocks = M.blocks.filter(b => !(b.x0 < x1 + pad && b.x1 > x0 - pad && b.y0 < y1 + pad && b.y1 > y0 - pad));
  M.blocks.push({ x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1, mall: true });
  for (let j = y0 - 1; j < y1 + 1; j++) for (let i = x0 - 1; i < x1 + 1; i++) M.lot[cidx(i, j)] = 3;
  // 外壁（入口は各辺に3か所、幅2マス）。壊れるのは一部分ずつ
  const gapsX = [x0 + 10, Math.floor((x0 + x1) / 2) - 1, x1 - 12], gapsY = [y0 + 8, Math.floor((y0 + y1) / 2) - 1, y1 - 10];
  const run = (horiz, fixed, a0, a1, gaps) => {
    let s = a0;
    const flush = e => { for (let p = s; p < e; p += 6) { const L = Math.min(6, e - p); if (L <= 0) continue; if (horiz) addBld(p, fixed, L, 1, 3, 'mallwall'); else addBld(fixed, p, 1, L, 3, 'mallwall'); } };
    for (const g of gaps) { flush(g); s = g + 2; }
    flush(a1);
  };
  run(true, y0, x0, x1, gapsX); run(true, y1 - 1, x0, x1, gapsX);
  run(false, x0, y0 + 1, y1 - 1, gapsY); run(false, x1 - 1, y0 + 1, y1 - 1, gapsY);
  for (const b of M.blds) if (b.kind === 'mallwall') { b.max = b.hp = b.hp * 3; b.hgt = C.CEIL; }   // 外壁は天井まで
  // 中：壁ぞいに2マスの通路を残し、店の区画と3マスの通路に分ける
  const ix0 = x0 + 3, ix1 = x1 - 3, iy0 = y0 + 3, iy1 = y1 - 3;
  const cut = (a, b) => { const out = []; let p = a; while (p < b - 3) { let e = Math.min(b, p + rint(6, 8)); if (b - e < 4) e = b; out.push([p, e]); p = e + 3; } return out; };
  const cxs = cut(ix0, ix1), cys = cut(iy0, iy1);
  const mid = (A, c) => A.reduce((m, s) => Math.abs((s[0] + s[1]) / 2 - c) < Math.abs((m[0] + m[1]) / 2 - c) ? s : m);
  const atX = mid(cxs, (x0 + x1) / 2), atY = mid(cys, (y0 + y1) / 2);
  const W = x1 - x0, H = y1 - y0, f2 = new Uint8Array(W * H);   // 2階の床のマス：1＝床・2＝床の上に2階の店
  const fi = (cx, cy) => (cx - x0) + (cy - y0) * W, setF = (cx, cy, v) => { if (cx > x0 && cy > y0 && cx < x1 - 1 && cy < y1 - 1) f2[fi(cx, cy)] = Math.max(f2[fi(cx, cy)], v); };
  const blk = [];   // 店の区画（2階の床をのせる）。[i][j] で引く
  cxs.forEach((sx, i) => cys.forEach((sy, j) => {
    const [a0, a1] = sx, [b0, b1] = sy, w = a1 - a0, h = b1 - b0;
    if (sx === atX && sy === atY) {   // 吹きぬけ：柱だけ（天井まで）
      for (const [px, py] of [[a0, b0], [a1 - 1, b0], [a0, b1 - 1], [a1 - 1, b1 - 1]]) addBld(px, py, 1, 1, 2, 'pillar').hgt = C.CEIL;
      return;
    }
    if (RNG() < 0.08) { addBld(Math.floor((a0 + a1) / 2), Math.floor((b0 + b1) / 2), 1, 1, 2, 'pillar').hgt = C.CEIL; return; }   // 広場（2階の床なし）
    // 店：長い方向に2〜3軒。奥行きが深ければ背中あわせに2列。上に2階の床がのるので、高さは床の下まで
    const along = w >= h, len = along ? w : h, dep = along ? h : w;
    const rows = dep >= 6 ? [[0, Math.floor(dep / 2)], [Math.floor(dep / 2), dep]] : [[0, dep]];
    for (const [r0, r1] of rows) {
      let p = 0;
      while (p < len) {
        let L = Math.min(len - p, rint(3, 5)); if (len - p - L > 0 && len - p - L < 3) L = len - p;
        const s = along ? addBld(a0 + p, b0 + r0, L, r1 - r0, 1, 'shop') : addBld(a0 + r0, b0 + p, r1 - r0, L, 1, 'shop');
        s.hgt = MALL_F2 - MALL_SLAB;
        p += L;
      }
    }
    // 2階：区画ぜんぶに床。まわり1マスは通路、内側は2階の店
    for (let cy = b0; cy < b1; cy++) for (let cx = a0; cx < a1; cx++) setF(cx, cy, w >= 4 && h >= 4 && cx > a0 && cx < a1 - 1 && cy > b0 && cy < b1 - 1 ? 2 : 1);
    blk.push({ i, j, a0, a1, b0, b1 });
  }));
  // 通路の交差に柱（天井まで。交差の上は吹きぬけ）
  for (let k = 0; k < cxs.length - 1; k++) for (let q = 0; q < cys.length - 1; q++) if (RNG() < 0.5) {
    const px = cxs[k][1] + 1, py = cys[q][1] + 1; if (!M.grid[cidx(px, py)]) addBld(px, py, 1, 1, 2, 'pillar').hgt = C.CEIL;
  }
  // 2階の回廊：外壁のすぐ内側1マス
  for (let cx = x0 + 1; cx < x1 - 1; cx++) { setF(cx, y0 + 1, 1); setF(cx, y1 - 2, 1); }
  for (let cy = y0 + 1; cy < y1 - 1; cy++) { setF(x0 + 1, cy, 1); setF(x1 - 2, cy, 1); }
  // 橋：となりあう区画どうし・外がわの区画と回廊を、幅1マスでつなぐ。全部の床がつながるまで足す
  const nI = cxs.length, nJ = cys.length, at = (i, j) => blk.find(b => b.i === i && b.j === j), cand = [];
  for (const b of blk) {
    const r = rint(b.b0, b.b1 - 1), c = rint(b.a0, b.a1 - 1);
    const E = at(b.i + 1, b.j), S2 = at(b.i, b.j + 1);
    if (E) cand.push({ a: b, b: E, cells: Array.from({ length: E.a0 - b.a1 }, (_, k) => [b.a1 + k, r]) });
    if (S2) cand.push({ a: b, b: S2, cells: Array.from({ length: S2.b0 - b.b1 }, (_, k) => [c, b.b1 + k]) });
    const rr = rint(b.b0, b.b1 - 1), cc = rint(b.a0, b.a1 - 1);   // 回廊へ
    if (b.i === 0) cand.push({ a: b, b: null, cells: Array.from({ length: b.a0 - (x0 + 2) }, (_, k) => [x0 + 2 + k, rr]) });
    if (b.i === nI - 1) cand.push({ a: b, b: null, cells: Array.from({ length: (x1 - 2) - b.a1 }, (_, k) => [b.a1 + k, rr]) });
    if (b.j === 0) cand.push({ a: b, b: null, cells: Array.from({ length: b.b0 - (y0 + 2) }, (_, k) => [cc, y0 + 2 + k]) });
    if (b.j === nJ - 1) cand.push({ a: b, b: null, cells: Array.from({ length: (y1 - 2) - b.b1 }, (_, k) => [cc, b.b1 + k]) });
  }
  const par = new Map(), root = x => { while (par.get(x) !== x) x = par.get(x); return x; };
  par.set('ring', 'ring'); for (const b of blk) par.set(b, b);
  const join = e => { const ra = root(e.a), rb = root(e.b || 'ring'); if (ra !== rb) par.set(ra, rb); for (const [cx, cy] of e.cells) setF(cx, cy, 1); e.used = true; };
  for (const e of cand) if (RNG() < (e.b ? 0.5 : 0.6)) join(e);
  for (const e of cand) if (!e.used && root(e.a) !== root(e.b || 'ring')) join(e);
  // 坂（エスカレーター）：回廊の内がわの通路に、幅1・長さ3マス。のぼった先は回廊からの橋。各辺に1〜2本
  const ramps = [], free1 = (cx, cy) => inb(cx, cy) && !M.grid[cidx(cx, cy)] && !f2[fi(cx, cy)];
  const lines = [   // [内がわの通路の列か行, 縦か, 範囲, のぼる向き(+/-)]
    { fix: x0 + 2, vert: true, lo: y0 + 3, hi: y1 - 3 }, { fix: x1 - 3, vert: true, lo: y0 + 3, hi: y1 - 3 },
    { fix: y0 + 2, vert: false, lo: x0 + 3, hi: x1 - 3 }, { fix: y1 - 3, vert: false, lo: x0 + 3, hi: x1 - 3 }];
  for (const Ln of lines) {
    const tops = []; for (let p = Ln.lo; p < Ln.hi; p++) { const [cx, cy] = Ln.vert ? [Ln.fix, p] : [p, Ln.fix]; if (f2[fi(cx, cy)]) tops.push(p); }   // 回廊からの橋のマス
    for (let k = tops.length - 1; k > 0; k--) { const j = Math.floor(RNG() * (k + 1)); const t = tops[k]; tops[k] = tops[j]; tops[j] = t; }
    let n = 0;
    for (const p of tops) {
      if (n >= 2) break;
      for (const sg of RNG() < 0.5 ? [1, -1] : [-1, 1]) {   // sg：のぼる向き（+1 なら p の手前の3マスから p へ）
        const ps = [p - sg, p - 2 * sg, p - 3 * sg, p - 4 * sg];   // 坂の3マスと、のぼり口の1マス
        const cells = ps.map(q => Ln.vert ? [Ln.fix, q] : [q, Ln.fix]);
        if (!cells.every(([cx, cy]) => free1(cx, cy)) || ps.some(q => q < Ln.lo - 1 || q >= Ln.hi + 1)) continue;
        if (ramps.some(r => Math.abs(r.cx - cells[1][0]) + Math.abs(r.cy - cells[1][1]) < 6)) continue;
        const c0 = Math.min(ps[0], ps[2]), dir = Ln.vert ? (sg > 0 ? 1 : 3) : (sg > 0 ? 0 : 2);
        const r = Ln.vert ? addTerr(Ln.fix, c0, 1, 3, MALL_F2, 'ramp', { dir, h0: 0, mall: true }) : addTerr(c0, Ln.fix, 3, 1, MALL_F2, 'ramp', { dir, h0: 0, mall: true });
        ramps.push(r); n++; break;
      }
    }
  }
  // 2階の床（1と2のマス）と2階の店（2のマス）を、なるべく大きな長方形にまとめて置く
  const rects = want => {
    const used = new Uint8Array(W * H), out = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (used[i + j * W] || !want(f2[i + j * W])) continue;
      let w = 1; while (i + w < W && !used[i + w + j * W] && want(f2[i + w + j * W])) w++;
      let h = 1; for (;;) { if (j + h >= H) break; let ok = true; for (let k = 0; k < w; k++) if (used[i + k + (j + h) * W] || !want(f2[i + k + (j + h) * W])) { ok = false; break; } if (!ok) break; h++; }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[i + a + (j + b) * W] = 1;
      out.push([x0 + i, y0 + j, w, h]);
    }
    return out;
  };
  for (const [cx, cy, w, h] of rects(v => v >= 1)) addFloor('slab', cx * CS, cy * CS, (cx + w) * CS, (cy + h) * CS, MALL_F2 - MALL_SLAB, MALL_F2);
  for (const [cx, cy, w, h] of rects(v => v === 2)) addFloor('shop2', cx * CS, cy * CS, (cx + w) * CS, (cy + h) * CS, MALL_F2, C.CEIL);
  // 配電盤：外壁の内側の通路のどこか（1階。上は2階の回廊）
  const side = rint(0, 3);
  const panel = side === 0 ? { x: (x0 + 5 + rint(0, W - 10)) * CS, y: (y0 + 1.3) * CS } : side === 1 ? { x: (x0 + 5 + rint(0, W - 10)) * CS, y: (y1 - 1.3) * CS }
    : side === 2 ? { x: (x0 + 1.3) * CS, y: (y0 + 5 + rint(0, H - 10)) * CS } : { x: (x1 - 1.3) * CS, y: (y0 + 5 + rint(0, H - 10)) * CS };
  M.mall = { x0: x0 * CS, y0: y0 * CS, x1: x1 * CS, y1: y1 * CS, cx0: x0, cy0: y0, cx1: x1, cy1: y1, panel, side, f2: MALL_F2, fmask: f2, W, H, ramps };
}
// ===== 2階の床・2階の店：動かない箱（M.floors）=====
// 形は隆壁の板と同じ持ち方（中心 x,y・長さ len・厚さ th・向き ca,sa＝0°）なので、wallDist・wallRayTT がそのまま使える
// M.fcell：マスごとに、そのマス（＋まわり1.5m）にかかる箱の一覧。足もと・ぶつかりはここだけ見る
function addFloor(kind, x0, y0, x1, y1, z0, z1) {
  const f = { type: 'floor', kind, x: (x0 + x1) / 2, y: (y0 + y1) / 2, len: x1 - x0, th: y1 - y0, a: 0, ca: 1, sa: 0, z0, z1, bx0: x0, by0: y0, bx1: x1, by1: y1, hp: 1e9, max: 1e9 };
  M.floors.push(f);
  if (!M.fcell) M.fcell = new Array(N * N).fill(null);
  const m = 1.5, c0 = Math.max(0, Math.floor((x0 - m) / CS)), c1 = Math.min(N - 1, Math.floor((x1 + m) / CS)), r0 = Math.max(0, Math.floor((y0 - m) / CS)), r1 = Math.min(N - 1, Math.floor((y1 + m) / CS));
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) { const i = cidx(cx, cy); (M.fcell[i] || (M.fcell[i] = [])).push(f); }
  return f;
}
function floorsNear(x, y) { if (!M.fcell) return null; const cx = Math.floor(x / CS), cy = Math.floor(y / CS); return inb(cx, cy) ? M.fcell[cidx(cx, cy)] : null; }
// 頭の上の床の下面（z より 1m 以上高い所でいちばん低い）。施設の中なら天井も。ジャンプとカメラの上限
function roofOver(x, y, r, z) {
  let top = M.mall && inMall(x, y) ? C.CEIL : Infinity;
  const FL = floorsNear(x, y);
  if (FL) for (const f of FL) if (f.z0 >= z + 1 && f.z0 < top && wallDist(f, x, y) < r) top = f.z0;
  return top;
}
function inMall(x, y) { const m = M.mall; return !!m && x > m.x0 && x < m.x1 && y > m.y0 && y < m.y1; }
function addBld(cx, cy, cw, ch, fl, kind) {
  const ob = { type: 'bld', kind: kind || 'house', cx, cy, cw, ch, x: cx * CS, y: cy * CS, w: cw * CS, h: ch * CS, fl, alive: true, hitT: -99, seed: Math.floor(RNG() * 1e6) };
  ob.max = ob.hp = cw * ch * 26 + fl * 18;
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) M.grid[cidx(cx + i, cy + j)] = ob;
  M.blds.push(ob);
  return ob;
}
function bldH(ob) { return ob.hgt !== undefined ? ob.hgt : ob.kind === 'container' ? ob.fl * 2.6 : ob.kind === 'shop' ? 3.4 : ob.fl * 3.2; }
function cellAt(x, y) { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); if (!inb(cx, cy)) return OOB; return M.grid[cidx(cx, cy)]; }

// ===== 隆壁：うすい板（中心・向き・長さ len・厚さ th）。マス目には入れず M.walls から直接しらべる =====
const WALL_H = 4.4;
function wallLocal(w, x, y) { const dx = x - w.x, dy = y - w.y; return [dx * w.ca + dy * w.sa, -dx * w.sa + dy * w.ca]; }   // [長さの向き, 厚さの向き]
function wallDist(w, x, y) {   // 点と板の水平の距離（中なら0）
  const [a, b] = wallLocal(w, x, y), ea = Math.max(0, Math.abs(a) - w.len / 2), eb = Math.max(0, Math.abs(b) - w.th / 2);
  return Math.hypot(ea, eb);
}
// 板の高さの範囲：地面から立てた壁は 0〜WALL_H、建物の横から生やした棚（ledge）は z0〜z1 のうすい板
const wz0 = w => w.z0 || 0, wz1 = w => w.z1 ?? WALL_H;
function wallAt(x, y, pad) { for (const w of M.walls) if (wallDist(w, x, y) <= (pad || 0)) return w; return null; }
function wallAtZ(x, y, z, pad) {
  for (const w of M.walls) if (z >= wz0(w) - 0.05 && z < wz1(w) + 0.05 && wallDist(w, x, y) <= (pad || 0)) return w;
  const FL = floorsNear(x, y); if (FL) for (const w of FL) if (z >= w.z0 - 0.05 && z < w.z1 + 0.05 && wallDist(w, x, y) <= (pad || 0)) return w;   // 2階の床・2階の店
  return null;
}
const wallsAny = () => M.walls.length || M.floors.length;
// 光線が板の平面の形に入る距離と出る距離（当たらない・中から出るときは Infinity）。under：中から出るのも許す（棚の下から）
function wallRayTT(w, x0, y0, dx, dy, under) {
  const [a0, b0] = wallLocal(w, x0, y0), da = dx * w.ca + dy * w.sa, db = -dx * w.sa + dy * w.ca;
  let t0 = -Infinity, t1 = Infinity;
  for (const [p, d, h] of [[a0, da, w.len / 2], [b0, db, w.th / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return null; continue; }
    let ta = (-h - p) / d, tb = (h - p) / d; if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return null;
  }
  if (t1 < 0) return null;
  if (t0 < 0) { if (!under) return null; t0 = 0; }
  return [t0, t1];
}
function wallRayT(w, x0, y0, dx, dy) { const r = wallRayTT(w, x0, y0, dx, dy); return r ? r[0] : Infinity; }
function wallRay(x0, y0, dx, dy, maxd, z0, kz) {
  let best = null;
  for (const w of M.walls) {
    const lo = wz0(w), hi = wz1(w), hz = z0 !== undefined;
    const r = wallRayTT(w, x0, y0, dx, dy, hz && lo > 0);
    if (!r || r[0] > maxd || (best && r[0] >= best.d)) continue;
    let t = r[0];
    if (hz) {   // 板の上・下を通るならこえる。上下の面から入るときは、その面をまたぐ所で当たる
      const t2 = Math.min(r[1], maxd), za = z0 + kz * t, zb = z0 + kz * t2;
      if (Math.max(za, zb) < lo || Math.min(za, zb) >= hi) continue;
      if (za < lo) t = (lo - z0) / kz; else if (za >= hi) t = (hi - z0) / kz;
      if (best && t >= best.d) continue;
    } else if (lo > 1.5) continue;   // 高さを見ない光線（経路・置き場所）は、高い所の棚を無視
    best = { d: t, ob: w };
  }
  // 2階の床・2階の店：高さを見る光線だけ（どれも 1.5m より上なので、高さを見ない光線には関係ない）。線のかこみの外の箱は先にはぶく
  if (M.floors.length && z0 !== undefined) {
    const ex = x0 + dx * maxd, ey = y0 + dy * maxd, ax = Math.min(x0, ex), bx = Math.max(x0, ex), ay = Math.min(y0, ey), by = Math.max(y0, ey);
    for (const w of M.floors) {
      if (w.bx1 < ax || w.bx0 > bx || w.by1 < ay || w.by0 > by) continue;
      const r = wallRayTT(w, x0, y0, dx, dy, true);
      if (!r || r[0] > maxd || (best && r[0] >= best.d)) continue;
      const lo = w.z0, hi = w.z1, t2 = Math.min(r[1], maxd), za = z0 + kz * r[0], zb = z0 + kz * t2;
      if (Math.max(za, zb) < lo || Math.min(za, zb) >= hi) continue;
      let t = r[0];
      if (za < lo) t = (lo - z0) / kz; else if (za >= hi) t = (hi - z0) / kz;
      if (best && t >= best.d) continue;
      best = { d: t, ob: w };
    }
  }
  return best;
}
// 経路探索で通れないマス（板がかかっているマス）を数える。下をくぐれる高い棚は数えない
function wallMark(w, add) {
  if (wz0(w) >= 1.8) return;
  const r = Math.max(w.len, w.th) / 2 + CS, x0 = Math.floor((w.x - r) / CS), x1 = Math.floor((w.x + r) / CS), y0 = Math.floor((w.y - r) / CS), y1 = Math.floor((w.y + r) / CS);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (!inb(cx, cy) || wallDist(w, (cx + 0.5) * CS, (cy + 0.5) * CS) > CS * 0.55) continue;
    const i = cidx(cx, cy); M.wblk[i] = Math.max(0, M.wblk[i] + (add ? 1 : -1));
  }
}
// 物のてっぺんの高さ（その上に乗れる）。地図の外・施設の外壁・柱は乗れない
function obTop(ob) {
  if (!ob) return 0;
  if (ob === OOB || ob.kind === 'mallwall' || ob.kind === 'pillar' || ob.kind === 'pylon') return 999;
  if (ob.type === 'wall') return wz1(ob);
  if (ob.kind === 'house') return bldH(ob) + roofRise(ob);
  if (ob.kind === 'tower') return bldH(ob) + 0.9;   // 屋上の手すりの高さ
  return bldH(ob);
}
// 家の切妻屋根の高さ（描いている形と同じ）と、その場所での屋根の面の高さ
function roofRise(ob) { const Wd = Math.min(ob.w, ob.h) + 0.6; return Math.min(3.2, Wd * 0.32); }
function obTopAt(ob, x, y) {
  if (ob && ob.kind === 'ramp') return rampAt(ob, x, y);
  if (!ob || ob.kind !== 'house') return obTop(ob);
  const along = ob.w >= ob.h, Wd = (along ? ob.h : ob.w) + 0.6, c = along ? y - (ob.y + ob.h / 2) : x - (ob.x + ob.w / 2);
  return bldH(ob) + roofRise(ob) * Math.max(0, 1 - Math.abs(c) / (Wd / 2));
}
// 足もとの高さ：円が重なっている物のうち、いまの高さ z 以下でいちばん高いてっぺん
function groundAt(x, y, r, z) {
  const x0 = Math.floor((x - r) / CS), x1 = Math.floor((x + r) / CS), y0 = Math.floor((y - r) / CS), y1 = Math.floor((y + r) / CS);
  let g = 0;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (!inb(cx, cy)) continue;
    const ob = M.grid[cidx(cx, cy)]; if (!ob) continue;
    const nx = clamp(x, cx * CS, cx * CS + CS), ny = clamp(y, cy * CS, cy * CS + CS);
    if ((x - nx) * (x - nx) + (y - ny) * (y - ny) >= r * r) continue;
    const rp = ob.kind === 'ramp', top = obTopAt(ob, rp ? clamp(x, ob.x, ob.x + ob.w) : nx, rp ? clamp(y, ob.y, ob.y + ob.h) : ny);   // 坂は坂全体でいちばん近い点の高さ
    if (top > z + 0.35 || top <= g) continue;
    g = top;
  }
  for (const w of M.walls) { const top = wz1(w); if (top > g && top <= z + 0.35 && wallDist(w, x, y) < r) g = top; }   // 隆壁・棚の上にも乗れる
  const FL = floorsNear(x, y); if (FL) for (const w of FL) { const top = w.z1; if (top > g && top <= z + 0.35 && wallDist(w, x, y) < r) g = top; }   // 2階の床
  if (g < 1.0 && z + 0.35 >= 1.0) for (const d of M.drums) if (d.alive && (x - d.x) * (x - d.x) + (y - d.y) * (y - d.y) < (r * 0.6 + 0.42) * (r * 0.6 + 0.42)) { g = 1.0; break; }   // ドラム缶の上
  return g;
}
// その点のいちばん上の面（屋根・地面）。乗れない物の上なら地面とみなす
function surfAt(x, y) { const g = groundAt(x, y, 0.3, 998); return g; }

// マス目を進む光線。最初にぶつかった物と距離を返す（なければ null）
// z0 を渡すと高さも見る：光線の高さ z0 + kz×距離 より低い物はこえる
function rayCast(x0, y0, dx, dy, maxd, z0, kz) {
  const g = rayGrid(x0, y0, dx, dy, maxd, z0, kz);
  if (!wallsAny()) return g;
  return wallRay(x0, y0, dx, dy, g ? g.d : maxd, z0, kz) || g;
}
function rayGrid(x0, y0, dx, dy, maxd, z0, kz) {
  let cx = Math.floor(x0 / CS), cy = Math.floor(y0 / CS);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(CS / dx) : Infinity, tdy = dy ? Math.abs(CS / dy) : Infinity;
  let tmx = dx > 0 ? ((cx + 1) * CS - x0) / dx : dx < 0 ? (cx * CS - x0) / dx : Infinity;
  let tmy = dy > 0 ? ((cy + 1) * CS - y0) / dy : dy < 0 ? (cy * CS - y0) / dy : Infinity;
  const hz = z0 !== undefined;
  for (let k = 0; k < 400; k++) {
    let t, ax;
    if (tmx < tmy) { t = tmx; tmx += tdx; cx += sx; ax = 'x'; } else { t = tmy; tmy += tdy; cy += sy; ax = 'y'; }
    if (t > maxd) return null;
    if (!inb(cx, cy)) return { d: t, ob: OOB, ax };
    const g = M.grid[cidx(cx, cy)];
    if (g) {
      if (hz) { const t2 = Math.min(tmx, tmy, maxd), zl = Math.min(z0 + kz * t, z0 + kz * t2); if (obTop(g) <= zl) continue; }
      return { d: t, ob: g, ax };   // ax：どちらの向きの面に当たったか（x＝東西の面）
    }
  }
  return null;
}
function rayFree(x0, y0, x1, y1, z0, z1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 0.01) return true;
  return !rayCast(x0, y0, dx / d, dy / d, d, z0, z0 === undefined ? 0 : (z1 - z0) / d);
}
// 目の高さどうしで見通せるか（屋根の上の相手も見える）
function los(a, b) { return rayFree(a.x, a.y, b.x, b.y, (a.z || 0) + 1.5, (b.z || 0) + 1.5); }
function clearLine(x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d < 0.01) return true;
  const nx = -dy / d * r, ny = dx / d * r;
  return rayFree(x0, y0, x1, y1) && rayFree(x0 + nx, y0 + ny, x1 + nx, y1 + ny) && rayFree(x0 - nx, y0 - ny, x1 - nx, y1 - ny);
}
// z を渡すと、その高さより低い物はぶつからない（跳んでいる・屋根の上）
function circleHits(x, y, r, z) {
  const x0 = Math.floor((x - r) / CS), x1 = Math.floor((x + r) / CS), y0 = Math.floor((y - r) / CS), y1 = Math.floor((y + r) / CS);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (inb(cx, cy) && !M.grid[cidx(cx, cy)]) continue;
    const nx = clamp(x, cx * CS, cx * CS + CS), ny = clamp(y, cy * CS, cy * CS + CS);
    if (z !== undefined && inb(cx, cy)) { const ob = M.grid[cidx(cx, cy)], rp = ob.kind === 'ramp'; if (obTopAt(ob, rp ? clamp(x, ob.x, ob.x + ob.w) : nx, rp ? clamp(y, ob.y, ob.y + ob.h) : ny) <= z + 0.35) continue; }   // 低い所（坂のはし・屋根の上から）はこえられる
    if ((x - nx) * (x - nx) + (y - ny) * (y - ny) < r * r) return true;
  }
  const zz = z || 0;
  for (const w of M.walls) if (zz + 0.35 < wz1(w) && zz + 1.8 > wz0(w) && wallDist(w, x, y) < r) return true;   // 体の高さ（足〜頭）が板にかかるとき
  const FL = floorsNear(x, y); if (FL) for (const w of FL) if (zz + 0.35 < w.z1 && zz + 1.8 > w.z0 && wallDist(w, x, y) < r) return true;   // 2階の床のふち・2階の店の壁
  if (!(z > 0.8)) for (const d of M.drums) if (d.alive && (x - d.x) * (x - d.x) + (y - d.y) * (y - d.y) < (r + 0.42) * (r + 0.42)) return true;   // ドラム缶
  return false;
}
function nearestFree(cx, cy) {
  cx = clamp(cx, 0, N - 1); cy = clamp(cy, 0, N - 1);
  for (let r = 0; r <= 10; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = cx + i, y = cy + j;
    if (inb(x, y) && !M.grid[cidx(x, y)]) return cidx(x, y);
  }
  return -1;
}
function freePoint(x, y) {   // 近くの通れる場所
  if (!circleHits(x, y, 1.1)) return { x, y };
  const k = nearestFree(Math.floor(x / CS), Math.floor(y / CS));
  return k < 0 ? { x, y } : { x: (k % N + 0.5) * CS, y: (Math.floor(k / N) + 0.5) * CS };
}

// ===== A* 経路探索（8方向・角は切らない）=====
const PF = { g: new Float32Array(N_MAX * N_MAX), came: new Int32Array(N_MAX * N_MAX), seen: new Uint32Array(N_MAX * N_MAX), done: new Uint32Array(N_MAX * N_MAX), stamp: 0 };
const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.414],[1,-1,1.414],[-1,1,1.414],[-1,-1,1.414]];
function hpush(h, f, i) { h.push([f, i]); let k = h.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (h[p][0] <= h[k][0]) break; [h[p], h[k]] = [h[k], h[p]]; k = p; } }
function hpop(h) {
  const top = h[0], last = h.pop();
  if (h.length) { h[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === k) break; [h[m], h[k]] = [h[k], h[m]]; k = m; } }
  return top;
}
// 足の遅くなる水：2＝運河・川（足×0.5）、1＝冠水（足×0.85）、0＝水なし（橋 water=2 の所も0）
function wetAt(x, y) { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); if (!inb(cx, cy)) return 0; const w = M.water[cidx(cx, cy)]; return w === 1 ? 2 : w === 3 ? 1 : 0; }
// 線の上（2m おき）に足の遅くなる水がないか
function dryLine(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 2);
  for (let i = 1; i <= n; i++) if (wetAt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}
// dry：NPCの「水を避ける」（04-ai.js aiSmart 'water'）。冠水も少し重く見て、近道で水を横切らない
function findPath(sx, sy, tx, ty, dry) {
  let s = nearestFree(Math.floor(sx / CS), Math.floor(sy / CS));
  let t = nearestFree(Math.floor(tx / CS), Math.floor(ty / CS));
  if (s < 0 || t < 0) return null;
  const st = ++PF.stamp, tcx = t % N, tcy = Math.floor(t / N);
  const hh = i => { const dx = Math.abs(i % N - tcx), dy = Math.abs(Math.floor(i / N) - tcy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const heap = [];
  PF.g[s] = 0; PF.seen[s] = st; PF.came[s] = -1; hpush(heap, hh(s), s);
  let it = 0;
  const itMax = Math.round(8000 * N * N / (105 * 105));   // 広いマップでは調べるマスもふやす
  while (heap.length && it++ < itMax) {
    const c = hpop(heap)[1];
    if (PF.done[c] === st) continue;
    PF.done[c] = st;
    if (c === t) break;
    const cx = c % N, cy = Math.floor(c / N);
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!inb(nx, ny)) continue;
      const ni = cidx(nx, ny);
      if (M.grid[ni] || (M.wblk[ni] && ni !== t) || PF.done[ni] === st) continue;
      if (dx && dy && (M.grid[cidx(cx + dx, cy)] || M.grid[cidx(cx, cy + dy)] || M.wblk[cidx(cx + dx, cy)] || M.wblk[cidx(cx, cy + dy)])) continue;
      const ng = PF.g[c] + cost + (M.rub[ni] ? 0.6 : 0) + (M.water[ni] === 1 ? (dry ? 5 : 2.5) : dry && M.water[ni] === 3 ? 0.6 : 0);   // 水の中はなるべく通らない（橋をわたる）
      if (PF.seen[ni] !== st || ng < PF.g[ni]) { PF.seen[ni] = st; PF.g[ni] = ng; PF.came[ni] = c; hpush(heap, ng + hh(ni), ni); }
    }
  }
  if (PF.done[t] !== st) return null;
  const cells = [];
  for (let c = t; c !== -1; c = PF.came[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => ({ x: (c % N + 0.5) * CS, y: (Math.floor(c / N) + 0.5) * CS }));
  if (!M.grid[cidx(clamp(Math.floor(tx / CS), 0, N - 1), clamp(Math.floor(ty / CS), 0, N - 1))]) pts[pts.length - 1] = { x: tx, y: ty };
  return smoothPath(sx, sy, pts, dry);
}
function smoothPath(sx, sy, pts, dry) {
  const out = []; let ax = sx, ay = sy, i = 0;
  // dry：もとの道すじ（i〜j）が水を通らないなら、近道も水を横切らない
  const wetOk = (j) => { for (let q = i; q <= j; q++) if (wetAt(pts[q].x, pts[q].y)) return true; return dryLine(ax, ay, pts[j].x, pts[j].y); };
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 14);
    while (j > i && !(clearLine(ax, ay, pts[j].x, pts[j].y, 1.1) && (!dry || wetOk(j)))) j--;
    out.push(pts[j]); ax = pts[j].x; ay = pts[j].y; i = j + 1;
  }
  return out;
}
