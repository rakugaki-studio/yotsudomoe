'use strict';
// ===== マップ：街区の生成・当たり判定・視線・経路 =====
const CS = C.CELL, N = C.N;
const OOB = { type: 'edge' };   // マップの外
const GS = C.MAP / 6;            // 区画（A1〜F6）の1辺
const M = { grid: null, rub: null, blds: [], walls: [], ver: 0 };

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
  M.grid = new Array(N * N).fill(null); M.rub = new Uint8Array(N * N); M.lot = new Uint8Array(N * N); M.blds = []; M.walls = []; M.blocks = []; M.mall = null; M.wblk = new Uint8Array(N * N); M.ver++;
  M.water = new Uint8Array(N * N); M.pads = []; M.drums = []; M.terr = [];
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
// ===== 商業施設：まん中に天井のある大きな建物。中は店・通路・吹きぬけ・柱 =====
function genMall() {
  const o = Math.floor((N - 90) / 2), x0 = 27 + o, x1 = 63 + o, y0 = 30 + o, y1 = 60 + o;   // 外壁の内側をふくむ範囲（マス）。マップのまん中
  // 範囲とそのまわりの建物・区画をどける
  const pad = 2, hit = b => b.cx < x1 + pad && b.cx + b.cw > x0 - pad && b.cy < y1 + pad && b.cy + b.ch > y0 - pad;
  for (const b of M.blds) if (hit(b)) for (let j = 0; j < b.ch; j++) for (let i = 0; i < b.cw; i++) M.grid[cidx(b.cx + i, b.cy + j)] = null;
  M.blds = M.blds.filter(b => !hit(b));
  M.blocks = M.blocks.filter(b => !(b.x0 < x1 + pad && b.x1 > x0 - pad && b.y0 < y1 + pad && b.y1 > y0 - pad));
  M.blocks.push({ x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1, mall: true });
  for (let j = y0 - 1; j < y1 + 1; j++) for (let i = x0 - 1; i < x1 + 1; i++) M.lot[cidx(i, j)] = 3;
  // 外壁（入口は各辺に2か所、幅2マス）。壊れるのは一部分ずつ
  const gapsX = [x0 + 10, x1 - 12], gapsY = [y0 + 8, y1 - 10];
  const run = (horiz, fixed, a0, a1, gaps) => {
    let s = a0;
    const flush = e => { for (let p = s; p < e; p += 6) { const L = Math.min(6, e - p); if (L <= 0) continue; if (horiz) addBld(p, fixed, L, 1, 3, 'mallwall'); else addBld(fixed, p, 1, L, 3, 'mallwall'); } };
    for (const g of gaps) { flush(g); s = g + 2; }
    flush(a1);
  };
  run(true, y0, x0, x1, gapsX); run(true, y1 - 1, x0, x1, gapsX);
  run(false, x0, y0 + 1, y1 - 1, gapsY); run(false, x1 - 1, y0 + 1, y1 - 1, gapsY);
  for (const b of M.blds) if (b.kind === 'mallwall') { b.max = b.hp = b.hp * 3; }
  // 中：壁ぞいに2マスの通路を残し、店の区画と3マスの通路に分ける
  const ix0 = x0 + 3, ix1 = x1 - 3, iy0 = y0 + 3, iy1 = y1 - 3;
  const cut = (a, b) => { const out = []; let p = a; while (p < b - 3) { let e = Math.min(b, p + rint(6, 8)); if (b - e < 4) e = b; out.push([p, e]); p = e + 3; } return out; };
  const cxs = cut(ix0, ix1), cys = cut(iy0, iy1);
  const mid = (A, c) => A.reduce((m, s) => Math.abs((s[0] + s[1]) / 2 - c) < Math.abs((m[0] + m[1]) / 2 - c) ? s : m);
  const atX = mid(cxs, (x0 + x1) / 2), atY = mid(cys, (y0 + y1) / 2);
  for (const sx of cxs) for (const sy of cys) {
    const [a0, a1] = sx, [b0, b1] = sy, w = a1 - a0, h = b1 - b0;
    if (sx === atX && sy === atY) {   // 吹きぬけ：柱だけ
      for (const [px, py] of [[a0, b0], [a1 - 1, b0], [a0, b1 - 1], [a1 - 1, b1 - 1]]) addBld(px, py, 1, 1, 2, 'pillar');
      continue;
    }
    if (RNG() < 0.08) { addBld(Math.floor((a0 + a1) / 2), Math.floor((b0 + b1) / 2), 1, 1, 2, 'pillar'); continue; }   // 広場
    // 店：長い方向に2〜3軒。奥行きが深ければ背中あわせに2列
    const along = w >= h, len = along ? w : h, dep = along ? h : w;
    const rows = dep >= 6 ? [[0, Math.floor(dep / 2)], [Math.floor(dep / 2), dep]] : [[0, dep]];
    for (const [r0, r1] of rows) {
      let p = 0;
      while (p < len) {
        let L = Math.min(len - p, rint(3, 5)); if (len - p - L > 0 && len - p - L < 3) L = len - p;
        if (along) addBld(a0 + p, b0 + r0, L, r1 - r0, 1, 'shop'); else addBld(a0 + r0, b0 + p, r1 - r0, L, 1, 'shop');
        p += L;
      }
    }
  }
  // 通路の交差に柱
  for (let k = 0; k < cxs.length - 1; k++) for (let q = 0; q < cys.length - 1; q++) if (RNG() < 0.5) {
    const px = cxs[k][1] + 1, py = cys[q][1] + 1; if (!M.grid[cidx(px, py)]) addBld(px, py, 1, 1, 2, 'pillar');
  }
  // 配電盤：外壁の内側の通路のどこか
  const side = rint(0, 3);
  const panel = side === 0 ? { x: (x0 + 5 + rint(0, 20)) * CS, y: (y0 + 1.3) * CS } : side === 1 ? { x: (x0 + 5 + rint(0, 20)) * CS, y: (y1 - 1.3) * CS }
    : side === 2 ? { x: (x0 + 1.3) * CS, y: (y0 + 14 + rint(0, 8)) * CS } : { x: (x1 - 1.3) * CS, y: (y0 + 14 + rint(0, 8)) * CS };
  M.mall = { x0: x0 * CS, y0: y0 * CS, x1: x1 * CS, y1: y1 * CS, cx0: x0, cy0: y0, cx1: x1, cy1: y1, panel, side };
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
function wallAtZ(x, y, z, pad) { for (const w of M.walls) if (z >= wz0(w) - 0.05 && z < wz1(w) + 0.05 && wallDist(w, x, y) <= (pad || 0)) return w; return null; }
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
  if (ob === OOB || ob.kind === 'mallwall' || ob.kind === 'pillar') return 999;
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
  if (g < 1.0 && z + 0.35 >= 1.0) for (const d of M.drums) if (d.alive && (x - d.x) * (x - d.x) + (y - d.y) * (y - d.y) < (r * 0.6 + 0.42) * (r * 0.6 + 0.42)) { g = 1.0; break; }   // ドラム缶の上
  return g;
}
// その点のいちばん上の面（屋根・地面）。乗れない物の上なら地面とみなす
function surfAt(x, y) { const g = groundAt(x, y, 0.3, 998); return g; }

// マス目を進む光線。最初にぶつかった物と距離を返す（なければ null）
// z0 を渡すと高さも見る：光線の高さ z0 + kz×距離 より低い物はこえる
function rayCast(x0, y0, dx, dy, maxd, z0, kz) {
  const g = rayGrid(x0, y0, dx, dy, maxd, z0, kz);
  if (!M.walls.length) return g;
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
const PF = { g: new Float32Array(N * N), came: new Int32Array(N * N), seen: new Uint32Array(N * N), done: new Uint32Array(N * N), stamp: 0 };
const DIRS = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.414],[1,-1,1.414],[-1,1,1.414],[-1,-1,1.414]];
function hpush(h, f, i) { h.push([f, i]); let k = h.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (h[p][0] <= h[k][0]) break; [h[p], h[k]] = [h[k], h[p]]; k = p; } }
function hpop(h) {
  const top = h[0], last = h.pop();
  if (h.length) { h[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === k) break; [h[m], h[k]] = [h[k], h[m]]; k = m; } }
  return top;
}
function findPath(sx, sy, tx, ty) {
  let s = nearestFree(Math.floor(sx / CS), Math.floor(sy / CS));
  let t = nearestFree(Math.floor(tx / CS), Math.floor(ty / CS));
  if (s < 0 || t < 0) return null;
  const st = ++PF.stamp, tcx = t % N, tcy = Math.floor(t / N);
  const hh = i => { const dx = Math.abs(i % N - tcx), dy = Math.abs(Math.floor(i / N) - tcy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const heap = [];
  PF.g[s] = 0; PF.seen[s] = st; PF.came[s] = -1; hpush(heap, hh(s), s);
  let it = 0;
  while (heap.length && it++ < 8000) {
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
      const ng = PF.g[c] + cost + (M.rub[ni] ? 0.6 : 0) + (M.water[ni] === 1 ? 2.5 : 0);   // 水の中はなるべく通らない（橋をわたる）
      if (PF.seen[ni] !== st || ng < PF.g[ni]) { PF.seen[ni] = st; PF.g[ni] = ng; PF.came[ni] = c; hpush(heap, ng + hh(ni), ni); }
    }
  }
  if (PF.done[t] !== st) return null;
  const cells = [];
  for (let c = t; c !== -1; c = PF.came[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => ({ x: (c % N + 0.5) * CS, y: (Math.floor(c / N) + 0.5) * CS }));
  if (!M.grid[cidx(clamp(Math.floor(tx / CS), 0, N - 1), clamp(Math.floor(ty / CS), 0, N - 1))]) pts[pts.length - 1] = { x: tx, y: ty };
  return smoothPath(sx, sy, pts);
}
function smoothPath(sx, sy, pts) {
  const out = []; let ax = sx, ay = sy, i = 0;
  while (i < pts.length) {
    let j = Math.min(pts.length - 1, i + 14);
    while (j > i && !clearLine(ax, ay, pts[j].x, pts[j].y, 1.1)) j--;
    out.push(pts[j]); ax = pts[j].x; ay = pts[j].y; i = j + 1;
  }
  return out;
}
