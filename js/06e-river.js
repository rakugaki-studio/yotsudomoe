'use strict';
// ===== 河川敷の見た目（地形は 01c-river.js）と、どのステージにも出す遠くの山なみ・町なみ =====
//  堤防：天端の道（アスファルトと白線）・町側の草の土手と階段・川側のコンクリートの護岸（目地）
//  河川敷：草むら・岸の葦・消波ブロックの山・グラウンドとバックネット
//  大橋：塔・横ばり・ケーブル・桁・街灯。くずれた建物（ruin）とがれき。冠水した道の水面
//  ?nomtn=1 で山なみを出さない
const RV_COL = () => {
  const n = S.tod === 'night', d = S.tod === 'dusk', snow = S.weather === 'snow';
  return {
    grass: snow ? '#e6e9eb' : n ? '#222a21' : d ? '#565a49' : '#6f8150', grassD: snow ? '#d4d8db' : n ? '#1b211b' : d ? '#4a4d3f' : '#5c6b43',
    reed: snow ? '#d9dcd5' : n ? '#2c3124' : d ? '#67654c' : '#8a8a55', conc: snow ? '#dfe2e4' : n ? '#4a4c52' : d ? '#857f86' : '#a5a39b',
    concD: snow ? '#c9cdd0' : n ? '#3a3c42' : d ? '#6f6a72' : '#8e8b84', asph: snow ? '#cfd3d6' : n ? '#25272d' : d ? '#4b4954' : '#5b5d62',
    line: n ? '#6f7178' : d ? '#bdb3b5' : '#e3e0d6', steel: n ? '#5b6069' : d ? '#9d97a2' : '#c3c7cc', dirt: snow ? '#e0e2e3' : n ? '#2f2b28' : d ? '#6e6058' : '#9a8569',
  };
};

// ----- 地面の絵（drawGround から）：河川敷の草・土の道・グラウンド・橋へ続く道・冠水した所の泥 -----
function groundRiver(c, k) {
  const R = M.river; if (!R) return;
  const P = RV_COL(), cs = CS * k, snow = S.weather === 'snow', night = S.tod === 'night';
  for (let i = 0; i < N * N; i++) {
    const z = M.zone[i], w = M.water[i]; if (!z && w !== 3) continue;
    const cx = i % N, cy = Math.floor(i / N), X = cx * cs, Y = cy * cs;
    if (z === 1) {   // 河川敷の草：濃淡のまだら
      c.fillStyle = P.grass; c.fillRect(X, Y, cs + 0.6, cs + 0.6);
      c.fillStyle = P.grassD; for (let q = 0; q < 10; q++) { const a = hashf(cx * 3.1 + cy * 7.3 + q); c.beginPath(); c.arc(X + hashf(q * 9 + cx * 1.7) * cs, Y + hashf(q * 5 + cy * 2.3) * cs, (0.4 + a * 0.9) * k, 0, 6.283); c.fill(); }
    } else if (z === 2) { c.fillStyle = P.concD; c.fillRect(X, Y, cs + 0.6, cs + 0.6); }   // 堤防の下（見えない）
    else if (z === 3) { c.fillStyle = P.asph; c.fillRect(X, Y, cs + 0.6, cs + 0.6); }   // 橋へ続く道
    if (w === 3) {   // 冠水：泥の色（上に水面）
      c.fillStyle = night ? '#1d2126' : snow ? '#9aa1a6' : S.tod === 'dusk' ? '#4d4a4e' : '#5d5a52'; c.fillRect(X, Y, cs + 0.6, cs + 0.6);
    }
  }
  // 河川敷の土の道：堤防の足もとにそって（はば 2.4m）
  c.fillStyle = P.dirt;
  for (const x of [R.bW0 * CS + 2.2, R.bE1 * CS - 4.6]) c.fillRect(x * k, 0, 2.4 * k, C.MAP * k);
  // 橋へ続く道のまん中の線
  c.fillStyle = P.line;
  for (let x = R.tW0 * CS; x < R.tE1 * CS; x += 6) c.fillRect(x * k, (R.main[0] + R.main[1]) / 2 * CS * k - 0.08 * k, 3 * k, 0.16 * k);
  // グラウンド：西の河川敷の、橋と陸閘からはなれた所
  const G = riverField(); if (G) {
    c.fillStyle = P.dirt; c.fillRect(G.x0 * k, G.y0 * k, (G.x1 - G.x0) * k, (G.y1 - G.y0) * k);
    c.strokeStyle = night ? 'rgba(170,170,170,.35)' : 'rgba(245,243,236,.85)'; c.lineWidth = Math.max(1, 0.12 * k);
    const hx = G.hx, hy = G.hy, a = 12;   // ホームから2本の線
    c.beginPath(); c.moveTo(hx * k, hy * k); c.lineTo((hx + a) * k, (hy - a * G.s) * k); c.moveTo(hx * k, hy * k); c.lineTo((hx + a) * k, (hy + a * G.s) * k); c.stroke();
    c.beginPath(); c.arc((hx + 8) * k, hy * k, 1.2 * k, 0, 6.283); c.stroke();   // マウンド
  }
}
// グラウンドの場所（毎回同じになるように地形から決める）
function riverField() {
  const R = M.river; if (!R) return null;
  if (R._field !== undefined) return R._field;
  let best = null;
  for (let y = 6; y < N - 26; y++) {
    let ok = true;
    for (let j = 0; j < 20 && ok; j++) { if (R.open[y + j]) ok = false; for (let x = R.bW0; x < R.wx0 && ok; x++) if (M.grid[cidx(x, y + j)]) ok = false; }
    if (ok && (!best || Math.abs(y + 10 - N * 0.55) < Math.abs(best + 10 - N * 0.55))) best = y;
  }
  R._field = best === null ? null : { x0: (R.bW0 + 0.8) * CS, x1: (R.wx0 - 0.3) * CS, y0: best * CS, y1: (best + 20) * CS, hx: (R.bW0 + 1.4) * CS, hy: (best + 10) * CS, s: 1 };
  return R._field;
}

// ----- くずれた建物と消波ブロック（makeBld から。倒れたら消える）-----
function makeRiverBld(b, g) {
  const L = [], sd = b.seed, H = bldH(b), P = RV_COL();
  const E = b._edge, edge = (geo, mt) => { const e = new THREE.EdgesGeometry(geo); e.applyMatrix4(mt); E.push(e.attributes.position.array); e.dispose(); };
  if (b.kind === 'block') {   // 消波ブロック：4本の脚の形を2段に積む
    const legs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(v => new THREE.Vector3(...v).normalize());
    const n = 4 + Math.floor(hashf(sd) * 3), leg = new THREE.CylinderGeometry(0.17, 0.32, 1.0, 6), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const top = i >= n - 2, px = b.x + 0.9 + hashf(sd + i * 3.1) * (CS - 1.8), pz = b.y + 0.9 + hashf(sd + i * 5.7) * (CS - 1.8), py = top ? Math.min(H - 0.55, 1.15) : 0.5;
      const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(hashf(sd + i) * 6.28, hashf(sd + i * 2) * 6.28, hashf(sd + i * 4) * 6.28));
      const col = shadeHex(P.conc, 0.9 + hashf(sd + i * 9) * 0.15);
      for (const d of legs) {
        const dd = d.clone().applyQuaternion(rot), q = new THREE.Quaternion().setFromUnitVectors(up, dd);
        L.push([leg, new THREE.Matrix4().compose(new THREE.Vector3(px + dd.x * 0.45, py + dd.y * 0.45, pz + dd.z * 0.45), q, new THREE.Vector3(1, 1, 1)), col]);
      }
    }
  } else {   // くずれた建物：中はがれきでうまり、外の壁がぎざぎざに残る。団地なら窓の穴と床のふち
    const tw = b.was === 'tower', ci = sd % WALLC.length, wc = WALLC[ci], wall = shadeHex(wc, S.tod === 'night' ? 0.35 : S.tod === 'dusk' ? 0.72 : 0.92), inner = shadeHex(P.conc, 0.75);
    const fill = new THREE.BoxGeometry(b.w - 0.7, H * 0.92, b.h - 0.7), fm = M4(b.x + b.w / 2, H * 0.46, b.y + b.h / 2); L.push([fill, fm, inner]);
    const sides = [[b.x, b.y, 1, 0, b.w], [b.x + b.w, b.y, 0, 1, b.h], [b.x + b.w, b.y + b.h, -1, 0, b.w], [b.x, b.y + b.h, 0, -1, b.h]];
    sides.forEach(([sx, sz, dx, dz, len], si) => {
      const n = Math.max(1, Math.round(len / 2)), sl = len / n, ry = Math.atan2(-dz, dx);
      for (let i = 0; i < n; i++) {
        const r = hashf(sd + si * 31 + i * 7.3), h = r < 0.12 ? H * 0.55 : H * (0.8 + 0.2 * hashf(sd * 1.3 + si * 17 + i * 3.9));
        const t = (i + 0.5) * sl, px = sx + dx * t - dz * -0.18, pz = sz + dz * t + dx * -0.18;
        const geo = new THREE.BoxGeometry(sl + 0.02, h, 0.36), mt = M4(px, h / 2, pz, 0, ry, 0);
        L.push([geo, mt, wall]); edge(geo, mt);
        if (tw) for (let f = 0; f * 3.2 + 2.3 < h; f++) {   // 窓の穴（暗い四角）
          if (hashf(sd + si * 5 + i * 11 + f) < 0.25) continue;
          L.push([new THREE.BoxGeometry(sl * 0.55, 1.2, 0.4), M4(px, f * 3.2 + 1.5, pz, 0, ry, 0), '#2e3135']);
        }
      }
    });
    if (tw) for (let f = 1; f * 3.2 < H - 0.4; f++) {   // 床のふち
      const geo = new THREE.BoxGeometry(b.w + 0.25, 0.22, b.h + 0.25), mt = M4(b.x + b.w / 2, f * 3.2, b.y + b.h / 2); L.push([geo, mt, shadeHex(wall, 0.85)]);
    }
    // 上：ななめに落ちかけた床の板と、つき出た鉄筋
    const lines = [];
    for (let i = 0; i < 3; i++) {
      const px = b.x + 1 + hashf(sd + i * 2.2) * (b.w - 2), pz = b.y + 1 + hashf(sd + i * 4.4) * (b.h - 2);
      L.push([new THREE.BoxGeometry(2.4 + hashf(sd + i) * 2, 0.22, 1.6 + hashf(sd + i * 3) * 1.4), M4(px, H * 0.92 + 0.2, pz, (hashf(sd + i * 6) - 0.5) * 0.7, hashf(sd + i * 8) * 3, (hashf(sd + i * 9) - 0.5) * 0.6), inner]);
      for (let q = 0; q < 4; q++) { const ax = px + (hashf(sd + q + i * 7) - 0.5) * 2, az = pz + (hashf(sd + q * 3 + i) - 0.5) * 2; lines.push(ax, H * 0.9, az, ax + (hashf(q + sd) - 0.5) * 0.6, H + 0.4 + hashf(q * 2 + sd) * 0.7, az + (hashf(q * 5 + sd) - 0.5) * 0.6); }
    }
    E.push(new Float32Array(lines));
  }
  const m = new THREE.Mesh(mergeGeo(L), vtoon()); m.castShadow = m.receiveShadow = true; g.add(m);
  return g;
}

// ----- 堤防・河川敷・大橋・冠水の水面（buildFeatures から）-----
function buildRiver(W) {
  const R = M.river; if (!R) return;
  const P = RV_COL(), H = RIV.H, few = typeof IN !== 'undefined' && IN.touch, snow = S.weather === 'snow', night = S.tod === 'night', dusk = S.tod === 'dusk';
  const body = [], top = [], deco = [], lines = [];
  for (const ob of R.levees) {
    const x = ob.x, z = ob.y, w = ob.w, d = ob.h;
    if (ob.kind === 'levee') {   // 天端：コンクリートの台＋アスファルトの道・白線
      body.push([new THREE.BoxGeometry(w, H, d), M4(x + w / 2, H / 2, z + d / 2), P.concD]);
      top.push([new THREE.BoxGeometry(w, 0.06, d), M4(x + w / 2, H + 0.03, z + d / 2), P.asph]);
      for (const ox of [0.7, w - 0.7]) top.push([new THREE.BoxGeometry(0.14, 0.02, d), M4(x + ox, H + 0.07, z + d / 2), P.line]);
      for (let s = 3; s < d - 2; s += 9) top.push([new THREE.BoxGeometry(0.12, 0.02, 3), M4(x + w / 2, H + 0.07, z + s + 1.5), P.line]);   // まん中の点線
      lines.push(x, H, z, x, H, z + d, x + w, H, z, x + w, H, z + d, x, 0, z, x, H, z, x + w, 0, z, x + w, H, z, x, 0, z + d, x, H, z + d, x + w, 0, z + d, x + w, H, z + d);
      continue;
    }
    // 坂（町側は草の土手・川側はコンクリートの護岸）
    const L = w, Wd = d, up = ob.dir === 0, h0 = 0, h1 = H, river = ob.face === 'river';
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(L, 0);
    if (up) { sh.lineTo(L, h1); sh.lineTo(L - RAMP_TOP, h1); sh.lineTo(0, h0); } else { sh.lineTo(L, h0); sh.lineTo(RAMP_TOP, h1); sh.lineTo(0, h1); }
    sh.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: Wd, bevelEnabled: false }), m = M4(x, 0, z);
    body.push([geo, m, river ? P.conc : P.grass]);
    const hAt = s => h0 + (h1 - h0) * Math.min(1, (up ? s : L - s) / (L - RAMP_TOP)), Pt = (s, k, y) => [x + s, y, z + k];
    const sA = up ? 0 : RAMP_TOP, sB = up ? L - RAMP_TOP : L;   // 坂の面の両はし
    if (river) {   // 護岸の目地：縦 2m ごと・横3本
      for (let k = 0; k <= Wd; k += 2) { const a = Pt(sA, k, hAt(sA) + 0.02), b = Pt(sB, k, hAt(sB) + 0.02); lines.push(...a, ...b); }
      for (const f of [0.25, 0.5, 0.75]) { const s = sA + (sB - sA) * f; lines.push(...Pt(s, 0, hAt(s) + 0.02), ...Pt(s, Wd, hAt(s) + 0.02)); }
      lines.push(...Pt(up ? 0 : L, 0, 0.02), ...Pt(up ? 0 : L, Wd, 0.02));
    } else {   // 土手：ところどころに階段と手すり
      for (let k = 14 + hashf(x + z) * 10; k < Wd - 4; k += 46) {
        const n = 8;
        for (let i = 0; i < n; i++) { const s = sA + (sB - sA) * (i + 0.5) / n; deco.push([new THREE.BoxGeometry((sB - sA) / n + 0.05, 0.32, 2.2), M4(x + s, hAt(s) - 0.05, z + k), P.conc]); }
        for (const o of [-1.2, 1.2]) { const a = Pt(sA, k + o, hAt(sA) + 0.95), b = Pt(sB, k + o, hAt(sB) + 0.95); lines.push(...a, ...b); for (const s of [sA, (sA + sB) / 2, sB]) lines.push(...Pt(s, k + o, hAt(s)), ...Pt(s, k + o, hAt(s) + 0.95)); }
      }
    }
    lines.push(...Pt(up ? L : 0, 0, H), ...Pt(up ? L : 0, Wd, H));
  }
  // 陸閘：堤防の切れ目の両がわにコンクリートの門柱と、扉のレール
  for (const [a, b] of R.gates) for (const [x0, x1] of [[R.tW0, R.bW0], [R.bE1, R.tE1]]) {
    const xc = (x0 + (x1 - x0) / 2) * CS;
    for (const y of [a * CS - 0.4, b * CS + 0.4]) deco.push([new THREE.BoxGeometry(1.0, H + 0.6, 0.8), M4(xc, (H + 0.6) / 2, y), P.concD]);
    deco.push([new THREE.BoxGeometry(0.25, 0.05, (b - a) * CS + 0.8), M4(xc, 0.025, (a + b) / 2 * CS), '#55585d']);
  }
  const bm = new THREE.Mesh(mergeGeo(body), vtoon()); bm.castShadow = bm.receiveShadow = true; W.add(bm);
  const tm = new THREE.Mesh(mergeGeo(top), vtoon()); tm.receiveShadow = true; W.add(tm);

  // 河川敷の草むらと岸の葦（見た目だけ。60m ごとにまとめる）
  const GR = [], blade = new THREE.ConeGeometry(0.11, 1, 3), gf = riverField();
  for (let i = 0; i < N * N; i++) {
    if (M.zone[i] !== 1 || M.grid[i]) continue;
    const cx = i % N, cy = Math.floor(i / N), X = cx * CS, Z = cy * CS;
    if (gf && X + CS > gf.x0 && X < gf.x1 && Z + CS > gf.y0 && Z < gf.y1) continue;
    const shore = [[1, 0], [-1, 0]].some(([dx]) => inb(cx + dx, cy) && M.water[cidx(cx + dx, cy)] === 1);
    const n = shore ? 3 : (hashf(cx * 1.3 + cy * 7.1) < (few ? 0.3 : 0.7) ? 1 + Math.floor(hashf(cx + cy * 3) * 2) : 0);
    for (let c = 0; c < n; c++) {
      const px = X + 0.5 + hashf(i * 3.3 + c) * (CS - 1), pz = Z + 0.5 + hashf(i * 5.9 + c * 2) * (CS - 1), tall = shore ? 1.5 + hashf(i + c) * 1.1 : 0.55 + hashf(i * 2 + c) * 0.6;
      const nb = shore ? 7 : 5, col = shore ? P.reed : (c % 2 ? P.grass : P.grassD);
      for (let q = 0; q < nb; q++) {
        const a = q / nb * 6.283 + hashf(i + q), r = 0.12 + hashf(i * 7 + q) * 0.25, tl = (hashf(q + i * 1.7) - 0.5) * 0.5;
        GR.push([blade, M4(px + Math.cos(a) * r, tall * 0.5, pz + Math.sin(a) * r, Math.sin(a) * 0.25 + tl, 0, -Math.cos(a) * 0.25, 1).multiply(new THREE.Matrix4().makeScale(1, tall, 1)), shadeHex(col, 0.85 + hashf(i + q * 3) * 0.3)]);
      }
    }
  }
  if (GR.length) W.add(stChunks(GR, vtoon(), false));

  // グラウンドのバックネット（見た目だけ）とベンチ
  if (gf) {
    const nt = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = night ? 'rgba(120,126,134,.55)' : 'rgba(70,74,80,.65)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y <= h; y += 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } }), transparent: true, side: THREE.DoubleSide, depthWrite: false });
    nt.map.repeat.set(3, 2); nt.map.wrapS = nt.map.wrapT = THREE.RepeatWrapping;
    const hx = gf.hx - 3, hy = gf.hy;
    // バックネット：うしろの1枚と、ななめ前へ開いた2枚（a→b の面）
    for (const [ax, az, bx, bz] of [[hx, hy - 4.5, hx, hy + 4.5], [hx, hy - 4.5, hx + 4, hy - 8], [hx, hy + 4.5, hx + 4, hy + 8]]) {
      const len = Math.hypot(bx - ax, bz - az), pl = new THREE.Mesh(new THREE.PlaneGeometry(len, 5.5), nt);
      pl.position.set((ax + bx) / 2, 2.75, (az + bz) / 2); pl.rotation.y = -Math.atan2(bz - az, bx - ax); W.add(pl);
      deco.push([new THREE.CylinderGeometry(0.08, 0.08, 5.6, 6), M4(bx, 2.8, bz), P.steel]);
    }
    for (const dz of [-4.5, 4.5]) deco.push([new THREE.CylinderGeometry(0.08, 0.08, 5.6, 6), M4(hx, 2.8, hy + dz), P.steel]);
    for (const dz of [-1, 1]) { deco.push([new THREE.BoxGeometry(0.4, 0.08, 3), M4(gf.hx + 3, 0.45, hy + dz * 9), '#7b6248']); deco.push([new THREE.BoxGeometry(0.08, 0.45, 2.8), M4(gf.hx + 3, 0.22, hy + dz * 9), '#55585d']); }
  }

  // 大橋：塔（4本の脚と横ばり）・ケーブル・桁・街灯
  const [m0, m1] = R.main, zA = m0 * CS, zB = m1 * CS, zc = (zA + zB) / 2;
  const deckX0 = R.tW0 * CS, deckX1 = R.tE1 * CS;
  for (const zz of [zA, zB]) {
    deco.push([new THREE.BoxGeometry(deckX1 - deckX0, 0.7, 0.5), M4((deckX0 + deckX1) / 2, -0.2, zz + (zz === zA ? -0.25 : 0.25)), P.steel]);   // 桁のふち
    deco.push([new THREE.BoxGeometry(deckX1 - deckX0, 0.25, 0.35), M4((deckX0 + deckX1) / 2, 0.12, zz + (zz === zA ? 0.17 : -0.17)), P.conc]);   // 歩道のふち石
  }
  const bridgeLights=[],origin=new THREE.Matrix4();
  const steelBlue = snow ? '#b6c4ce' : '#375976';
  for (const ob of R.pylons) {
    const px = ob.x + CS / 2, pz = ob.y + CS / 2, ht = 26;
    deco.push([new THREE.BoxGeometry(2.2, ht, 2.2), M4(px, ht / 2, pz), P.steel]);
    deco.push([new THREE.BoxGeometry(2.6, 0.6, 2.6), M4(px, ht + 0.3, pz), shadeHex(P.steel, 0.8)]);
    for(const level of [1.65,11.9,24.5]){
      deco.push([new THREE.BoxGeometry(2.48,.86,2.48),M4(px,level,pz),steelBlue]);
      deco.push([new THREE.BoxGeometry(2.5,.14,2.5),M4(px,level-.35,pz),'#d3af65']);
    }
    bridgeLights.push([new THREE.CylinderGeometry(.17,.21,.47,8),M4(px,26.85,pz),'#ff5738']);
    for(const dx of [-1,1])for(const dz of [-1,1]){
      deco.push([new THREE.BoxGeometry(.18,23,.18),M4(px+dx*1.07,12.6,pz+dz*1.07),steelBlue]);
    }
    lines.push(px - 1.1, 0, pz - 1.1, px - 1.1, ht, pz - 1.1, px + 1.1, 0, pz + 1.1, px + 1.1, ht, pz + 1.1, px - 1.1, 0, pz + 1.1, px - 1.1, ht, pz + 1.1, px + 1.1, 0, pz - 1.1, px + 1.1, ht, pz - 1.1);
  }
  const pxs = [...new Set(R.pylons.map(o => o.x + CS / 2))];
  for (const px of pxs) {
    const zs = R.pylons.filter(o => o.x + CS / 2 === px).map(o => o.y + CS / 2); if (zs.length < 2) continue;
    const z0 = Math.min(...zs), z1 = Math.max(...zs);
    for (const y of [12, 24.5]) deco.push([new THREE.BoxGeometry(1.6, 1.4, z1 - z0), M4(px, y, (z0 + z1) / 2), shadeHex(P.steel, 0.9)]);
    // ケーブル：塔の上から、橋の両はしへ扇のように
    for (const zz of [z0, z1]) for (const dir of [-1, 1]) for (let i = 1; i <= 7; i++) {
      // 中央径間では左右の斜材を橋の中央の手前で止める。
      const span = Math.max(...pxs)-Math.min(...pxs);
      const inner = dir*((Math.min(...pxs)+Math.max(...pxs))/2-px)>0;
      if(inner && i>5)continue;
      const ex = px + dir * i * (inner?(span/2-1)/5:5.5), ez = zz === z0 ? zA - 0.1 : zB + 0.1;
      if(few || V3.quality==='fast') lines.push(px,18+i*.82,zz,ex,1.1,ez);
      else {
        stBar(deco,origin,[px,18+i*.82,zz],[ex,1.1,ez],.085,'#708592');
        deco.push([new THREE.BoxGeometry(.45,1.3,.47),M4(ex,.65,ez),steelBlue]);
      }
    }
  }
  for(const zz of [zA,zB]){
    for(let x=deckX0+1;x<deckX1;x+=4){
      bridgeLights.push([new THREE.BoxGeometry(1.55,.08,.09),M4(x,.265,zz),night||dusk?'#89deec':'#eee5d0']);
    }
  }
  const led=new THREE.MeshBasicMaterial({vertexColors:true});
  led.userData.bloom=night||dusk;
  W.add(new THREE.Mesh(mergeGeo(bridgeLights),led));
  // 街灯：橋の両がわに 12m ごと
  const lampP = [];
  for (let x = deckX0 + 4; x < deckX1; x += 12) for (const zz of [zA + 0.4, zB - 0.4]) {
    deco.push([new THREE.CylinderGeometry(0.07, 0.1, 6.5, 6), M4(x, 3.25, zz), P.steel]);
    deco.push([new THREE.BoxGeometry(1.2, 0.1, 0.12), M4(x, 6.45, zz + (zz < zc ? 0.5 : -0.5), 0, Math.PI / 2, 0), P.steel]);
    lampP.push([x, 6.35, zz + (zz < zc ? 1.0 : -1.0)]);
  }
  if (lampP.length) {
    const lm = new THREE.MeshBasicMaterial({ color: night || dusk ? '#ffe6b0' : '#d8d6cc' }); if (night || dusk) lm.userData.bloom = true;
    const ins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.14, 0.3), lm, lampP.length), mt = new THREE.Matrix4();
    lampP.forEach((p, i) => ins.setMatrixAt(i, mt.makeTranslation(p[0], p[1], p[2]))); W.add(ins);
    if (night || dusk) {
      const halo = glowPoints(lampP.length, night ? 5 : 3.2), hp = halo.geometry.attributes.position, hc = halo.geometry.attributes.color, lc = new THREE.Color('#ffe2a8').multiplyScalar(night ? 0.55 : 0.3);
      lampP.forEach((p, i) => { hp.setXYZ(i, p[0], p[1] - 0.1, p[2]); hc.setXYZ(i, lc.r, lc.g, lc.b); }); halo.material.userData.nobloom = true; W.add(halo);
    }
  }
  // 河川敷の橋の下の道のふち（草との境に手すり）
  for (let x = R.bW0; x < R.bE1; x++) for (const [y, ny] of [[m0, m0 - 1], [m1 - 1, m1]]) {
    if (!inb(x, ny) || M.zone[cidx(x, ny)] !== 1) continue;
    railing(deco, x * CS, (y === m0 ? y : y + 1) * CS, (x + 1) * CS, (y === m0 ? y : y + 1) * CS, 0.05, '#6e7378');
  }

  if (deco.length) { const dm = new THREE.Mesh(mergeGeo(deco), vtoon()); dm.castShadow = true; dm.receiveShadow = true; W.add(dm); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  W.add(new THREE.LineSegments(lg, V3.lineMat));

  // 川の水を濁った色に・流れを速く。冠水の水面（うすく明るい）
  if (V3.waterMat) { V3.waterMat.color.set(snow ? '#7b8a8f' : night ? '#1d2a2c' : dusk ? '#445368' : '#37697a'); V3.waterMat.opacity = 0.86; V3.riverFlow = true; }
  const pos = [], uv = [];
  for (let i = 0; i < N * N; i++) if (M.water[i] === 3) {
    const x = (i % N) * CS, z = Math.floor(i / N) * CS, q = [[x, z], [x + CS, z], [x + CS, z + CS], [x, z + CS]];
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(q[k][0], 0.04, q[k][1]); uv.push(q[k][0] / 7, q[k][1] / 7); }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const rip = canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(0,0,0,.14)'; c.lineWidth = 1.5;
      for (let k = 0; k < 16; k++) { const x = hashf(k * 2.1) * w, y = hashf(k * 3.7 + 1) * h, r = 4 + hashf(k + 5) * 10; c.beginPath(); c.ellipse(x, y, r, r * 0.6, 0, 0, 6.283); c.stroke(); }   // 雨の輪
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1; for (let k = 0; k < 8; k++) { const x = hashf(k + 40) * w, y = hashf(k + 50) * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y - 1); c.stroke(); }
    });
    V3.floodMat = new THREE.MeshLambertMaterial({ color: night ? '#2a3a48' : dusk ? '#6c7380' : '#7f8f96', map: rip, transparent: true, opacity: 0.55, depthWrite: false });
    const fm = new THREE.Mesh(g, V3.floodMat); fm.renderOrder = 1; W.add(fm);
  } else V3.floodMat = null;
}
// 地面のがれき（くずれた建物のまわり。はじめからある分だけ）
function buildRubble(W) {
  const L = [], few = typeof IN !== 'undefined' && IN.touch, P = RV_COL();
  for (let i = 0; i < N * N; i++) {
    if (!M.rub[i] || M.grid[i]) continue;
    const cx = i % N, cy = Math.floor(i / N), n = few ? 2 : 5;
    for (let q = 0; q < n; q++) {
      const h = hashf(i * 1.7 + q * 3.3), s = 0.3 + h * 0.9;
      L.push([new THREE.BoxGeometry(s, 0.15 + hashf(i + q * 5) * 0.4, s * (0.6 + hashf(q + i * 2) * 0.8)), M4(cx * CS + 0.4 + hashf(i * 3 + q) * 3.2, 0.1, cy * CS + 0.4 + hashf(i * 5 + q * 7) * 3.2, (h - 0.5) * 0.6, h * 6, (hashf(q * 9 + i) - 0.5) * 0.5), shadeHex(P.conc, 0.7 + h * 0.4)]);
    }
  }
  if (L.length) W.add(stChunks(L, vtoon(), true));
}

// ----- 遠くの山なみと町なみ：カメラについて動く背景（霧の色にまぜて、遠いほど空にとける）-----
function buildBackdrop(W) {
  V3.mtn = null;
  if (typeof Q !== 'undefined' && Q.get('nomtn')) return;
  const P = SKY[S.tod], night = S.tod === 'night', wet = S.weather !== 'clear';
  const fog = new THREE.Color(S.weather === 'snow' ? (night ? '#2a3140' : '#dfe3e8') : P.fog);
  const mix = (hex, k) => '#' + fog.clone().lerp(new THREE.Color(hex), k).getHexString();
  const G = new THREE.Group();
  const ridge = (R, base, amp, seed, col) => {
    const n = 180, pos = [];
    const hgt = a => base + amp * (0.55 * Math.max(0, Math.sin(a * 3 + seed)) + 0.3 * (Math.sin(a * 7.3 + seed * 2) * 0.5 + 0.5) + 0.15 * (Math.sin(a * 17.1 + seed * 5) * 0.5 + 0.5));
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, h0 = hgt(a0), h1 = hgt(a1);
      const p = (a, y) => [Math.cos(a) * R, y, Math.sin(a) * R];
      pos.push(...p(a0, -20), ...p(a1, -20), ...p(a1, h1), ...p(a0, -20), ...p(a1, h1), ...p(a0, h0));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, fog: false, side: THREE.DoubleSide }));
    m.renderOrder = -0.5; G.add(m);
  };
  const k = wet ? 0.22 : night ? 0.5 : 0.42;
  ridge(840, 40, 150, 1.3, mix(night ? '#0b0f1c' : '#56606e', k));
  ridge(760, 15, 70, 4.1, mix(night ? '#0a0d16' : '#4c5560', k * 1.35));
  // 町なみ：低い箱のシルエット
  const pos = [], R = 640;
  for (let a = 0; a < 6.2832;) {
    const wd = (8 + hashf(a * 31) * 24) / R, h = 8 + Math.pow(hashf(a * 17 + 3), 2) * 46, gap = hashf(a * 7) < 0.15 ? 14 / R : 0;
    const p = (t, y) => [Math.cos(t) * R, y, Math.sin(t) * R], a1 = a + wd;
    pos.push(...p(a, -10), ...p(a1, -10), ...p(a1, h), ...p(a, -10), ...p(a1, h), ...p(a, h));
    a = a1 + gap + 0.6 / R;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const sm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: mix(night ? '#090b12' : '#59606a', k * 1.7), fog: false, side: THREE.DoubleSide }));
  sm.renderOrder = -0.4; G.add(sm);
  if (night && !wet) {   // 夜の町の小さな明かり
    const n = 260, pg = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const t = hashf(i * 3.1) * 6.2832, y = 4 + hashf(i * 7.7) * 30; a.set([Math.cos(t) * (R - 2), y, Math.sin(t) * (R - 2)], i * 3); }
    pg.setAttribute('position', new THREE.BufferAttribute(a, 3));
    G.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffd9a0, size: 1.6, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.7 })));
  }
  G.traverse(o => { if (o.material) o.material.userData.noOcc = true; });
  V3.mtn = G; W.add(G);
}
function syncRiver(cp) {
  if (V3.mtn && cp) V3.mtn.position.set(cp.x, 0, cp.z);
  const t = performance.now() / 1000;
  if (V3.riverFlow && V3.waterMat && V3.waterMat.map) V3.waterMat.map.offset.y = (t * 0.16) % 1;   // 川は速く流れる（南へ）
  if (V3.floodMat && V3.floodMat.map) { V3.floodMat.map.offset.x = (t * 0.01) % 1; V3.floodMat.map.offset.y = (t * 0.05) % 1; }
}
